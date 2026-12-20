import { PDFDocument } from "pdfkit";
import { fileURLToPath } from "node:url";
import {
  buildSlotNames,
  compatibilityLabels,
  quoteMoney,
  quoteTime,
} from "../../shared/build-quote.js";
const regular = fileURLToPath(
  new URL("../assets/fonts/BeVietnamPro-Regular.ttf", import.meta.url),
);
const bold = fileURLToPath(
  new URL("../assets/fonts/BeVietnamPro-Bold.ttf", import.meta.url),
);
export async function renderBuildQuotePdf(quote) {
  const doc = new PDFDocument({
    size: "A4",
    margin: 36,
    bufferPages: true,
    info: { Title: quote.title, Author: quote.storeName },
  });
  const chunks = [];
  const complete = new Promise((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont("Body", regular);
  doc.registerFont("Bold", bold);
  doc.font("Body");
  const width = doc.page.width - 72,
    bottom = doc.page.height - 60;
  function ensure(height) {
    if (doc.y + height > bottom) doc.addPage();
  }
  function paragraph(
    text,
    { size = 9, bold = false, color = "#23383f", gap = 7 } = {},
  ) {
    doc
      .font(bold ? "Bold" : "Body")
      .fontSize(size)
      .fillColor(color);
    const height = doc.heightOfString(text, { width, lineGap: 3 });
    ensure(height + gap);
    doc.text(text, 36, doc.y, { width, lineGap: 3 });
    doc.y += gap;
  }
  paragraph(quote.storeName, {
    size: 16,
    bold: true,
    color: "#00675e",
    gap: 10,
  });
  paragraph(quote.title, { size: 21, bold: true, gap: 10 });
  paragraph(
    "Thời điểm tạo: " + quoteTime(quote.generatedAt) + " (giờ Việt Nam)",
    { color: "#526972", gap: 16 },
  );
  const columns = [
    { label: "Loại", width: 55 },
    { label: "Linh kiện", width: 213 },
    { label: "SL", width: 28 },
    { label: "Đơn giá", width: 105 },
    { label: "Thành tiền", width: width - 401 },
  ];
  function tableHeader() {
    ensure(30);
    const y = doc.y;
    doc.rect(36, y, width, 27).fill("#eaf4f1");
    let x = 36;
    doc.font("Bold").fontSize(8).fillColor("#13473e");
    for (const col of columns) {
      doc.text(col.label, x + 5, y + 8, {
        width: col.width - 10,
        lineBreak: false,
      });
      x += col.width;
    }
    doc.x = 36;
    doc.y = y + 29;
  }
  tableHeader();
  for (const item of quote.items) {
    const values = [
      buildSlotNames[item.slot],
      item.name,
      String(item.quantity),
      quoteMoney(item.unitPrice),
      quoteMoney(item.lineTotal),
    ];
    doc.font("Body").fontSize(8);
    const height = Math.max(
      32,
      ...values.map(
        (value, i) =>
          doc.heightOfString(value, {
            width: columns[i].width - 10,
            lineGap: 2,
          }) + 16,
      ),
    );
    if (doc.y + height > bottom) {
      doc.addPage();
      tableHeader();
    }
    const y = doc.y;
    let x = 36;
    for (let i = 0; i < columns.length; i++) {
      doc
        .font("Body")
        .fontSize(8)
        .fillColor("#23383f")
        .text(values[i], x + 5, y + 8, {
          width: columns[i].width - 10,
          lineGap: 2,
        });
      x += columns[i].width;
    }
    doc
      .moveTo(36, y + height)
      .lineTo(36 + width, y + height)
      .strokeColor("#dbe5e3")
      .stroke();
    doc.y = y + height + 2;
    doc.x = 36;
    if (item.availability !== "in_stock")
      paragraph("Lưu ý: " + item.name + " — hiện hết hàng/không đủ tồn.", {
        size: 8,
        color: "#9a4d1a",
      });
  }
  doc.y += 12;
  paragraph("Tổng tiền cấu hình: " + quoteMoney(quote.total), {
    size: 15,
    bold: true,
    color: "#a83d20",
    gap: 14,
  });
  paragraph("Kiểm tra tương thích", { size: 12, bold: true });
  paragraph(compatibilityLabels[quote.status], {
    size: 10,
    bold: true,
    color: quote.status === "compatible" ? "#17613f" : "#9a4d1a",
  });
  if (quote.missingSlots.length)
    paragraph(
      "Chưa chọn: " +
        quote.missingSlots
          .map((s) =>
            s === "gpu"
              ? "VGA (tùy chọn nếu CPU có đồ họa tích hợp)"
              : buildSlotNames[s],
          )
          .join(", ") +
        ".",
    );
  for (const check of quote.checks)
    paragraph(compatibilityLabels[check.status] + ": " + check.reason, {
      size: 8.5,
    });
  paragraph(quote.disclaimer, { size: 8.5, color: "#526972", gap: 12 });
  paragraph(quote.note, { size: 9, bold: true });
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    doc
      .font("Body")
      .fontSize(8)
      .fillColor("#647677")
      .text(`Trang ${i + 1}/${pages.count}`, 36, doc.page.height - 52, {
        width,
        align: "right",
        lineBreak: false,
      });
  }
  doc.end();
  return complete;
}
