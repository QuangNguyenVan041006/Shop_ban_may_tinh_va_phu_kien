import { useEffect, useRef, useState, useCallback } from "react";
export function useAsyncResource(loader, key) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(() => ({
    key,
    attempt: 0,
    data: null,
    error: null,
    loading: true,
  }));
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  useEffect(() => {
    const controller = new AbortController(),
      load = loaderRef.current;
    setState({ key, attempt, data: null, error: null, loading: true });
    Promise.resolve()
      .then(() => {
        if (!controller.signal.aborted) return load(controller.signal);
      })
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ key, attempt, data, error: null, loading: false });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState({ key, attempt, data: null, error, loading: false });
      });
    return () => controller.abort();
  }, [key, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    ...(state.key === key && state.attempt === attempt
      ? state
      : { data: null, error: null, loading: true }),
    retry,
  };
}
