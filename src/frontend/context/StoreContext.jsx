import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import { stored } from "../utils/storage.js";
import { getPreviewCatalog } from "../services/preview-data.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { useMockData } from "../config/runtime.js";
import { currentUser } from "../services/account.js";
import { subscribeToAuthChanges } from "../services/auth-events.js";
import {
  fetchCart,
  addCartItem,
  changeCartItem,
  clearRemoteCart,
} from "../services/cart.js";
const StoreContext = createContext(null),
  CART_KEY = "pcshop:preview-cart:v1";
function clean(value, products = null) {
  if (!value || Array.isArray(value) || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([id, n]) =>
        (products === null || products.some((p) => p.id === id)) &&
        Number.isSafeInteger(n) &&
        n > 0 &&
        n <= 99,
    ),
  );
}
export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw Error("useStore must be used inside StoreProvider");
  return value;
}
export function StoreProvider({ children }) {
  useEffect(subscribeToAuthChanges, []);
  const preview = useAsyncResource(getPreviewCatalog, "preview-data");
  const products = preview.data?.products || [];
  const [cart, setCart] = useState({}),
    [remote, R] = useState(null),
    [loading, L] = useState(false),
    [error, E] = useState(null),
    [busy, B] = useState(false),
    [notice, setNotice] = useState(""),
    [modal, setModal] = useState(""),
    [authReturnTo, setAuthReturnTo] = useState("");
  function requestLogin() {
    const path = window.location.hash.slice(1);
    setAuthReturnTo(
      path.startsWith("/") && !path.startsWith("//") ? path : "/",
    );
    setNotice("Vui lòng đăng nhập hoặc đăng ký để sử dụng tính năng này.");
    setModal("Đăng nhập");
  }
  async function requireAccount() {
    try {
      await currentUser();
      return true;
    } catch (err) {
      if (err.status === 401) {
        window.dispatchEvent(new Event("pcshop:auth-expired"));
        requestLogin();
      } else setNotice(err.message);
      return false;
    }
  }
  useEffect(() => {
    if (!useMockData && Object.keys(clean(stored(CART_KEY, {}))).length)
      setNotice(
        "Giỏ tham khảo cũ chưa có mã SKU hợp lệ để nhập. Vui lòng chọn lại sản phẩm từ danh mục hiện tại.",
      );
  }, []);
  const generation = useRef(0);
  useEffect(() => {
    const clear = (event) => {
      if (useMockData) return;
      generation.current++;
      if (event.detail?.merged)
        setNotice(
          [
            "Đã hợp nhất giỏ khách vào tài khoản.",
            ...(event.detail.warnings || []),
          ].join(" "),
        );
      R(null);
      remoteRef.current = null;
      setCart({});
      E(null);
      L(false);
    };
    window.addEventListener("pcshop:auth-changed", clear);
    window.addEventListener("pcshop:auth-expired", clear);
    return () => {
      window.removeEventListener("pcshop:auth-changed", clear);
      window.removeEventListener("pcshop:auth-expired", clear);
    };
  }, []);
  const lock = useRef(false),
    remoteRef = useRef(null);
  useEffect(() => {
    if (useMockData && preview.data)
      setCart((current) => {
        const next = clean(current, products);
        return JSON.stringify(next) === JSON.stringify(current)
          ? current
          : next;
      });
  }, [preview.data]);
  useEffect(() => {
    remoteRef.current = remote;
  }, [remote]);
  useEffect(() => {
    if (useMockData && preview.data)
      try {
        localStorage.setItem(CART_KEY, JSON.stringify(clean(cart, products)));
      } catch {
        setNotice("Trình duyệt không cho lưu giỏ hàng.");
      }
  }, [cart, preview.data]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  const loadCart = useCallback(async (signal) => {
    if (useMockData) return;
    const epoch = generation.current;
    L(true);
    E(null);
    try {
      const data = await fetchCart(signal);
      if (!signal?.aborted && epoch === generation.current) {
        R(data);
        remoteRef.current = data;
      }
    } catch (err) {
      if (
        err.status === 401 &&
        !signal?.aborted &&
        epoch === generation.current
      ) {
        R(null);
        remoteRef.current = null;
        setCart({});
        E(null);
        return;
      }
      if (!signal?.aborted && epoch === generation.current) E(err);
    } finally {
      if (!signal?.aborted && epoch === generation.current) L(false);
    }
  }, []);
  async function mutate(operation) {
    if (lock.current) return false;
    lock.current = true;
    const epoch = generation.current;
    B(true);
    E(null);
    try {
      const data = await operation();
      if (epoch !== generation.current) return false;
      R(data);
      remoteRef.current = data;
      return true;
    } catch (err) {
      if (epoch !== generation.current) return false;
      E(err);
      if (err.status === 401) requestLogin();
      setNotice(err.message);
      if (err.code === "CART_VERSION_CONFLICT") await loadCart();
      return false;
    } finally {
      lock.current = false;
      B(false);
    }
  }
  async function add(id, quantity = 1) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return false;
    if (!(await requireAccount())) return false;
    if (useMockData) {
      if (!products.some((p) => p.id === id)) return false;
      setCart((current) => ({
        ...current,
        [id]: Math.min(99, (current[id] || 0) + quantity),
      }));
      setNotice("Đã thêm sản phẩm vào giỏ tham khảo");
      return true;
    }
    return mutate(async () => {
      const current = remoteRef.current || (await fetchCart());
      return addCartItem({
        skuId: id,
        quantity,
        expectedVersion: current.version,
      });
    });
  }
  async function qty(id, quantity) {
    if (!Number.isSafeInteger(quantity)) return false;
    if (!(await requireAccount())) return false;
    if (useMockData) {
      setCart((current) => {
        if (!Object.hasOwn(current, id)) return current;
        const next = { ...current };
        if (quantity <= 0) delete next[id];
        else next[id] = Math.min(99, quantity);
        return next;
      });
      return true;
    }
    return mutate(() =>
      changeCartItem(id, {
        quantity,
        expectedVersion: remoteRef.current?.version,
      }),
    );
  }
  async function clearCart() {
    if (!(await requireAccount())) return false;
    if (useMockData) {
      setCart({});
      return true;
    }
    return mutate(() =>
      clearRemoteCart({ expectedVersion: remoteRef.current?.version }),
    );
  }
  const items = useMockData
    ? products
        .filter((p) => cart[p.id])
        .map((p) => ({
          ...p,
          skuId: p.id,
          quantity: cart[p.id],
          unitPrice: p.price,
          lineTotal: p.price * cart[p.id],
          availability: "preview",
          maxPurchasableQuantity: 99,
        }))
    : remote?.items || [];
  const visibleCart = useMockData
    ? cart
    : Object.fromEntries(items.map((p) => [p.id, p.quantity]));
  const subtotal = useMockData
    ? items.reduce((sum, p) => sum + p.lineTotal, 0)
    : remote?.subtotal || 0;
  return (
    <StoreContext.Provider
      value={{
        cart: visibleCart,
        setCart,
        items,
        subtotal,
        version: remote?.version,
        loading: useMockData ? preview.loading : loading,
        error: useMockData ? preview.error : error,
        busy,
        loadCart,
        add,
        qty,
        clearCart,
        notice,
        setNotice,
        modal,
        setModal,
        requestLogin,
        requireAccount,
        authReturnTo,
        setAuthReturnTo,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}
