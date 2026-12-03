"use client";

import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import { saveAs } from "file-saver";

export interface PdfExportOptions {
  filename?: string;
  landscape?: boolean;
  scale?: number;
  quality?: number;
}

type RenderUnit =
  | { kind: "block"; node: HTMLElement }
  | { kind: "table"; table: HTMLTableElement };

/**
 * Extrae recursivamente unidades atómicas (bloques y tablas) preservando el orden visual
 * para paginar por filas sin cortar ninguna fila y repitiendo encabezados en cada página.
 */
function collectRenderUnits(root: HTMLElement, out: RenderUnit[]) {
  const children = Array.from(root.children) as HTMLElement[];
  for (const child of children) {
    const tag = child.tagName.toUpperCase();
    if (tag === "STYLE" || tag === "SCRIPT") continue;

    // Ignorar elementos ocultos (botones, print-hidden, etc.)
    if (child.style.display === "none") continue;

    if (tag === "TABLE") {
      out.push({ kind: "table", table: child as HTMLTableElement });
      continue;
    }

    const nestedTables = child.querySelectorAll("table");
    if (nestedTables.length === 0) {
      out.push({ kind: "block", node: child });
      continue;
    }

    // Si el contenedor envuelve una o más tablas junto a títulos/banners, descendemos
    collectRenderUnits(child, out);
  }
}

function buildTableShell(sourceTable: HTMLTableElement): {
  tableEl: HTMLTableElement;
  tbodyEl: HTMLTableSectionElement;
} {
  const tableEl = document.createElement("table");
  tableEl.className = sourceTable.className;
  tableEl.setAttribute("data-pdf-table", "true");

  const colgroup = sourceTable.querySelector(":scope > colgroup");
  if (colgroup) {
    tableEl.appendChild(colgroup.cloneNode(true));
  }

  const thead = sourceTable.querySelector(":scope > thead");
  if (thead) {
    tableEl.appendChild(thead.cloneNode(true));
  }

  const tbodyEl = document.createElement("tbody");
  const srcTbody = sourceTable.querySelector(":scope > tbody");
  if (srcTbody) {
    tbodyEl.className = srcTbody.className;
  }
  tableEl.appendChild(tbodyEl);

  return { tableEl, tbodyEl };
}

/**
 * Motor centralizado de exportación PDF LDDEC.
 * - Normaliza tipografía, interlineado, padding y bordes uniformes en todos los reportes.
 * - Oculta automáticamente elementos interactivos (botones, iconos de ordenamiento, etc.).
 * - Pagina a nivel de DOM fila por fila: nunca parte una fila entre páginas y repite
 *   automáticamente el <thead> en cada página de continuación.
 * - Renderiza cada página por separado en canvas (evita el límite de altura de Safari iOS).
 */
export async function exportReportToPdf(
  target: string | HTMLElement,
  options: PdfExportOptions = {}
): Promise<void> {
  const {
    filename = "reporte-lddec.pdf",
    landscape = false,
    scale = 2,
    quality = 0.95,
  } = options;

  const element =
    typeof target === "string" ? document.getElementById(target) : target;

  if (!element) {
    console.error(`exportReportToPdf: Element "${target}" not found.`);
    throw new Error(
      "No se encontró el contenido del reporte para generar el PDF."
    );
  }

  const pageWidthMm = landscape ? 297 : 210;
  const pageHeightMm = landscape ? 210 : 297;
  const marginXMm = 10;
  const marginTopMm = 10;
  const marginBottomMm = 14; // reserva espacio para pie "Página X de Y"
  const contentWidthMm = pageWidthMm - marginXMm * 2;
  const contentHeightMm = pageHeightMm - marginTopMm - marginBottomMm;

  const containerWidthPx = landscape ? 1120 : 820;
  const usablePageHeightPx = Math.floor(
    (contentHeightMm / contentWidthMm) * containerWidthPx
  );

  // Clonar el árbol del reporte y preparar sandbox fuera de pantalla
  const clone = element.cloneNode(true) as HTMLElement;

  const sandbox = document.createElement("div");
  sandbox.id = "pdf-export-offscreen-sandbox";
  sandbox.style.position = "fixed";
  sandbox.style.top = "0";
  sandbox.style.left = "-99999px";
  sandbox.style.width = `${containerWidthPx}px`;
  sandbox.style.minWidth = `${containerWidthPx}px`;
  sandbox.style.maxWidth = `${containerWidthPx}px`;
  sandbox.style.backgroundColor = "#ffffff";
  sandbox.style.color = "#0f172a";
  sandbox.style.zIndex = "-9999";
  sandbox.style.overflow = "visible";
  sandbox.style.boxSizing = "border-box";

  // Limpiar nodos interactivos y revelar encabezados de impresión en el clon
  const allElements = clone.querySelectorAll("*");
  allElements.forEach((node) => {
    const el = node as HTMLElement;
    const cls = typeof el.className === "string" ? el.className : "";

    if (
      cls.includes("print:block") ||
      cls.includes("header-logo") ||
      cls.includes("header-title") ||
      cls.includes("header-subtitle") ||
      cls.includes("meta-info")
    ) {
      el.classList.remove("hidden");
      el.style.display = "block";
    } else if (cls.includes("print:flex")) {
      el.classList.remove("hidden");
      el.style.display = "flex";
    }

    if (
      cls.includes("print-hidden") ||
      cls.includes("print:hidden") ||
      el.tagName === "BUTTON" ||
      el.getAttribute("data-pdf-ignore") === "true"
    ) {
      el.style.display = "none";
    }
  });

  // Eliminar iconos de ordenamiento en encabezados de tabla dentro del clon
  clone
    .querySelectorAll(
      "thead svg, th svg.lucide-chevrons-up-down, th svg.lucide-arrow-up, th svg.lucide-arrow-down"
    )
    .forEach((svg) => {
      (svg as HTMLElement).style.display = "none";
    });

  // Estilos centralizados de reporte PDF (resuelven cortes verticales, truncado y alineación)
  const printStyle = document.createElement("style");
  printStyle.textContent = `
    #pdf-export-offscreen-sandbox,
    #pdf-export-offscreen-sandbox * {
      box-sizing: border-box !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      animation: none !important;
      transition: none !important;
    }
    #pdf-export-offscreen-sandbox {
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif !important;
      color: #0f172a !important;
      background: #ffffff !important;
      font-variant-numeric: tabular-nums !important;
    }
    #pdf-export-offscreen-sandbox .pdf-page-sheet {
      position: relative !important;
      width: ${containerWidthPx}px !important;
      min-width: ${containerWidthPx}px !important;
      max-width: ${containerWidthPx}px !important;
      background: #ffffff !important;
      color: #0f172a !important;
      padding: 4px 2px 6px 2px !important;
      overflow: visible !important;
    }
    #pdf-export-offscreen-sandbox .header-logo {
      position: absolute !important;
      top: 4px !important;
      right: 4px !important;
      width: 68px !important;
      height: 68px !important;
      object-fit: contain !important;
      display: block !important;
    }
    #pdf-export-offscreen-sandbox .header-title {
      font-size: 15pt !important;
      font-weight: 900 !important;
      text-transform: uppercase !important;
      line-height: 1.25 !important;
      margin-bottom: 2px !important;
      color: #0f172a !important;
      padding-right: 84px !important;
    }
    #pdf-export-offscreen-sandbox .header-subtitle {
      font-size: 11.5pt !important;
      font-weight: 700 !important;
      color: #1d4ed8 !important;
      text-transform: uppercase !important;
      line-height: 1.3 !important;
      margin-bottom: 6px !important;
      padding-right: 84px !important;
    }
    #pdf-export-offscreen-sandbox .meta-info {
      font-size: 8.5pt !important;
      font-weight: 600 !important;
      color: #475569 !important;
      text-transform: uppercase !important;
      line-height: 1.4 !important;
      margin-bottom: 12px !important;
    }
    #pdf-export-offscreen-sandbox h3 {
      font-size: 10.5pt !important;
      font-weight: 800 !important;
      line-height: 1.35 !important;
      margin: 10px 0 6px 0 !important;
      color: #0f172a !important;
    }
    #pdf-export-offscreen-sandbox div:has(> table),
    #pdf-export-offscreen-sandbox div:has(> div > table) {
      border-radius: 0 !important;
      box-shadow: none !important;
      overflow: visible !important;
      border: none !important;
      padding: 0 !important;
      margin: 0 !important;
    }
    #pdf-export-offscreen-sandbox table {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      table-layout: fixed !important;
      border-collapse: collapse !important;
      border: 1px solid #0f172a !important;
      margin-top: 4px !important;
      margin-bottom: 12px !important;
      font-variant-numeric: tabular-nums !important;
    }
    #pdf-export-offscreen-sandbox tr {
      border: none !important;
    }
    #pdf-export-offscreen-sandbox th {
      background-color: #f1f5f9 !important;
      border: 1px solid #0f172a !important;
      color: #0f172a !important;
      font-weight: 800 !important;
      font-size: 8.2pt !important;
      padding: 8px 6px !important;
      vertical-align: middle !important;
      line-height: 1.35 !important;
      height: auto !important;
      min-height: 30px !important;
      overflow: visible !important;
      white-space: normal !important;
      word-wrap: break-word !important;
    }
    #pdf-export-offscreen-sandbox td {
      border: 1px solid #334155 !important;
      color: #0f172a !important;
      font-size: 8.5pt !important;
      padding: 7px 6px !important;
      vertical-align: middle !important;
      line-height: 1.42 !important;
      height: auto !important;
      min-height: 28px !important;
      overflow: visible !important;
      white-space: normal !important;
      word-wrap: break-word !important;
      overflow-wrap: break-word !important;
    }
    #pdf-export-offscreen-sandbox .truncate {
      overflow: visible !important;
      text-overflow: clip !important;
      white-space: normal !important;
      max-width: none !important;
      word-break: break-word !important;
    }
    #pdf-export-offscreen-sandbox .whitespace-nowrap {
      white-space: nowrap !important;
    }
    #pdf-export-offscreen-sandbox td span,
    #pdf-export-offscreen-sandbox td div,
    #pdf-export-offscreen-sandbox th span,
    #pdf-export-offscreen-sandbox th div {
      overflow: visible !important;
      line-height: 1.4 !important;
    }
    #pdf-export-offscreen-sandbox [class*="rounded-full"] {
      height: auto !important;
      min-height: 20px !important;
      line-height: 1.35 !important;
      padding: 3px 7px !important;
      display: inline-block !important;
      overflow: visible !important;
      vertical-align: middle !important;
    }
    #pdf-export-offscreen-sandbox tfoot td {
      background-color: #f8fafc !important;
      border-top: 1.5px solid #0f172a !important;
      border-bottom: 1.5px solid #0f172a !important;
      font-weight: 800 !important;
      font-size: 9pt !important;
      padding: 9px 6px !important;
      color: #0f172a !important;
    }
    #pdf-export-offscreen-sandbox th.text-left,
    #pdf-export-offscreen-sandbox td.text-left {
      text-align: left !important;
    }
    #pdf-export-offscreen-sandbox th.text-center,
    #pdf-export-offscreen-sandbox td.text-center {
      text-align: center !important;
    }
    #pdf-export-offscreen-sandbox th.text-right,
    #pdf-export-offscreen-sandbox td.text-right {
      text-align: right !important;
    }
    #pdf-export-offscreen-sandbox th svg,
    #pdf-export-offscreen-sandbox [data-pdf-ignore="true"] {
      display: none !important;
    }
    #pdf-export-offscreen-sandbox .bg-card,
    #pdf-export-offscreen-sandbox .bg-muted,
    #pdf-export-offscreen-sandbox .bg-background {
      background-color: #ffffff !important;
    }
    #pdf-export-offscreen-sandbox .text-muted-foreground,
    #pdf-export-offscreen-sandbox .text-foreground {
      color: #0f172a !important;
    }
  `;

  sandbox.appendChild(printStyle);
  document.body.appendChild(sandbox);

  try {
    if (document.fonts) {
      await document.fonts.ready;
    }

    // Recopilar unidades de renderizado del clon
    const units: RenderUnit[] = [];
    collectRenderUnits(clone, units);

    // Construir páginas DOM respetando usablePageHeightPx sin partir filas
    const pages: HTMLDivElement[] = [];
    const createNewPage = (): HTMLDivElement => {
      const sheet = document.createElement("div");
      sheet.className = "pdf-page-sheet";
      sandbox.appendChild(sheet);
      pages.push(sheet);
      return sheet;
    };

    let currentPage = createNewPage();

    if (units.length === 0) {
      currentPage.appendChild(clone);
    } else {
      for (const unit of units) {
        if (unit.kind === "block") {
          const blockClone = unit.node.cloneNode(true) as HTMLElement;
          currentPage.appendChild(blockClone);
          if (
            currentPage.scrollHeight > usablePageHeightPx &&
            currentPage.children.length > 1
          ) {
            currentPage.removeChild(blockClone);
            currentPage = createNewPage();
            currentPage.appendChild(blockClone);
          }
          continue;
        }

        // Unidad de tabla: paginación fila por fila con repetición de <thead>
        const srcTable = unit.table;
        const srcRows = Array.from(
          srcTable.querySelectorAll(":scope > tbody > tr")
        ) as HTMLTableRowElement[];
        const srcTfoot = srcTable.querySelector(
          ":scope > tfoot"
        ) as HTMLTableSectionElement | null;

        let { tableEl, tbodyEl } = buildTableShell(srcTable);
        currentPage.appendChild(tableEl);

        // Si ni siquiera el encabezado + primera fila caben en la página actual, abrir página nueva
        if (srcRows.length > 0) {
          const testFirst = srcRows[0].cloneNode(true) as HTMLTableRowElement;
          tbodyEl.appendChild(testFirst);
          const overflowsOnFirst =
            currentPage.scrollHeight > usablePageHeightPx &&
            currentPage.children.length > 1;
          tbodyEl.removeChild(testFirst);

          if (overflowsOnFirst) {
            currentPage.removeChild(tableEl);
            currentPage = createNewPage();
            ({ tableEl, tbodyEl } = buildTableShell(srcTable));
            currentPage.appendChild(tableEl);
          }
        }

        for (const row of srcRows) {
          const rowClone = row.cloneNode(true) as HTMLTableRowElement;
          tbodyEl.appendChild(rowClone);

          if (
            currentPage.scrollHeight > usablePageHeightPx &&
            tbodyEl.children.length > 1
          ) {
            tbodyEl.removeChild(rowClone);
            currentPage = createNewPage();
            ({ tableEl, tbodyEl } = buildTableShell(srcTable));
            currentPage.appendChild(tableEl);
            tbodyEl.appendChild(rowClone);
          }
        }

        if (srcTfoot) {
          const tfootClone = srcTfoot.cloneNode(true) as HTMLTableSectionElement;
          tableEl.appendChild(tfootClone);

          if (
            currentPage.scrollHeight > usablePageHeightPx &&
            tbodyEl.children.length > 1
          ) {
            tableEl.removeChild(tfootClone);
            const lastRow = tbodyEl.lastElementChild;
            if (lastRow && tbodyEl.children.length > 1) {
              tbodyEl.removeChild(lastRow);
            }
            currentPage = createNewPage();
            ({ tableEl, tbodyEl } = buildTableShell(srcTable));
            currentPage.appendChild(tableEl);
            if (lastRow) {
              tbodyEl.appendChild(lastRow);
            }
            tableEl.appendChild(tfootClone);
          }
        }
      }
    }

    // Esperar a que todas las imágenes en las páginas estén cargadas
    const images = Array.from(sandbox.querySelectorAll("img"));
    if (images.length > 0) {
      await Promise.all(
        images.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((res) => {
            img.onload = res;
            img.onerror = res;
          });
        })
      );
    }

    await new Promise((res) => setTimeout(res, 150));

    const orientation = landscape ? "landscape" : "portrait";
    const pdf = new jsPDF({
      orientation,
      unit: "mm",
      format: "a4",
      compress: true,
    });

    const totalPages = pages.length;

    for (let i = 0; i < totalPages; i++) {
      const sheet = pages[i];
      const canvas = await html2canvas(sheet, {
        scale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        width: containerWidthPx,
        windowWidth: containerWidthPx,
      });

      if (i > 0) {
        pdf.addPage("a4", orientation);
      }

      const imgData = canvas.toDataURL("image/jpeg", quality);
      const renderedWidthMm = contentWidthMm;
      let renderedHeightMm = (canvas.height / canvas.width) * contentWidthMm;

      // Seguridad por si un bloque único excede levemente el alto útil
      if (renderedHeightMm > contentHeightMm) {
        const ratio = contentHeightMm / renderedHeightMm;
        renderedHeightMm = contentHeightMm;
        const scaledWidthMm = renderedWidthMm * ratio;
        const offsetX = marginXMm + (contentWidthMm - scaledWidthMm) / 2;
        pdf.addImage(
          imgData,
          "JPEG",
          offsetX,
          marginTopMm,
          scaledWidthMm,
          renderedHeightMm,
          undefined,
          "FAST"
        );
      } else {
        pdf.addImage(
          imgData,
          "JPEG",
          marginXMm,
          marginTopMm,
          renderedWidthMm,
          renderedHeightMm,
          undefined,
          "FAST"
        );
      }

      // Pie de página con numeración limpia
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        `Laboratorio del Denim Ecuador  •  Página ${i + 1} de ${totalPages}`,
        pageWidthMm - marginXMm,
        pageHeightMm - 6,
        { align: "right" }
      );
    }

    const pdfBlob = pdf.output("blob");
    const safeFilename = filename.endsWith(".pdf")
      ? filename
      : `${filename}.pdf`;

    const isIOS =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    if (isIOS) {
      const blobUrl = URL.createObjectURL(pdfBlob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = safeFilename;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } else {
      saveAs(pdfBlob, safeFilename);
    }
  } finally {
    if (document.body.contains(sandbox)) {
      document.body.removeChild(sandbox);
    }
  }
}
