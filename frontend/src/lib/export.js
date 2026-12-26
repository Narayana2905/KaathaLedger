import { formatAmount, formatDate } from "@/lib/format";
import { todayInIndia } from "@/lib/engine/dates";
export function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
const slug = (title) => `${title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}-${todayInIndia()}`;
const cell = (row, key, type) => {
    const v = row[key] ?? "";
    return type === "money" && typeof v === "number" ? formatAmount(v) : String(v);
};
const value = (row, key, type, bold) => {
    const v = row[key] ?? "";
    if (typeof v === "number") {
        return { value: v, type: Number, ...(type === "money" ? { format: "#,##0.00" } : {}), ...(bold ? { fontWeight: "bold" } : {}) };
    }
    return { value: v, type: String, ...(bold ? { fontWeight: "bold" } : {}) };
};
export async function exportPdf(report) {
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
    const doc = new jsPDF({ orientation: report.columns.length > 6 ? "landscape" : "portrait", unit: "pt", format: "a4" });
    doc.setFontSize(16);
    doc.text(report.title, 40, 44);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`${report.subtitle}  |  Generated ${formatDate(todayInIndia())}  |  Amounts in INR`, 40, 60);
    autoTable(doc, {
        startY: 76,
        head: [report.columns.map((c) => c.label)],
        body: report.rows.map((r) => report.columns.map((c) => cell(r, c.key, c.type))),
        ...(report.totals ? { foot: [report.columns.map((c) => cell(report.totals ?? {}, c.key, c.type))] } : {}),
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [31, 74, 58], textColor: 255 },
        footStyles: { fillColor: [235, 232, 222], textColor: 20, fontStyle: "bold" },
        columnStyles: Object.fromEntries(report.columns.map((c, i) => [i, { halign: c.type === "text" ? "left" : "right" }])),
        showFoot: "lastPage",
        margin: { left: 40, right: 40 },
    });
    downloadBlob(doc.output("blob"), `${slug(report.title)}.pdf`);
}
export async function exportExcel(report) {
    const { default: writeExcelFile } = await import("write-excel-file/browser");
    const data = [
        [{ value: report.title, type: String, fontWeight: "bold" }],
        [{ value: report.subtitle, type: String }],
        [],
        report.columns.map((c) => ({ value: c.label, type: String, fontWeight: "bold" })),
        ...report.rows.map((r) => report.columns.map((c) => value(r, c.key, c.type, false))),
        ...(report.totals ? [report.columns.map((c) => value(report.totals ?? {}, c.key, c.type, true))] : []),
    ];
    const blob = await writeExcelFile(data, {
        columns: report.columns.map((c) => ({ width: c.type === "text" ? (c.key === "description" ? 44 : 22) : 18 })),
        sheet: "Report",
    }).toBlob();
    downloadBlob(blob, `${slug(report.title)}.xlsx`);
}
