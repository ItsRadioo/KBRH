const library = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
const aliases = {
  firstName: ["first name", "given name"],
  lastName: ["last name", "surname"],
  dob: ["date of birth", "dob"],
  phone: ["home phone", "work other phone", "phone number"],
  city: ["city"]
};
const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function dateOfBirth(value) {
  let parts = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!parts) {
    const local = value.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/);
    if (local) parts = [local[0], local[3], local[2], local[1]];
  }
  if (!parts) return "";
  const [,year,month,day] = parts;
  const iso = year + "-" + month.padStart(2,"0") + "-" + day.padStart(2,"0");
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === iso && date <= new Date() ? iso : "";
}

export function extractApplicationFields(widgets, lines) {
  const result = {};
  for (const [key, names] of Object.entries(aliases)) {
    for (const name of names) {
      const widget = widgets.find(item => [item.fieldName, item.alternativeText].some(label => normalize(label) === name) && typeof item.fieldValue === "string" && item.fieldValue.trim());
      const pattern = new RegExp("^" + name.replaceAll(" ", "\\s+") + "\\s*:\\s*([^:]+)$", "i");
      const inline = lines.map(line => line.trim().match(pattern)).find(Boolean);
      const value = (widget?.fieldValue || inline?.[1] || "").trim();
      if (key === "dob") result[key] = dateOfBirth(value.replace(/^\(dd\/mm\/yyyy\)\s*/i,""));
      else if (key === "phone") {
        const digits = value.replace(/\D/g,"");
        if (/^1?\d{10}$/.test(digits)) result[key] = digits.slice(-10);
      } else if (/^[\p{L}][\p{L}\p{M} .’'-]{0,79}$/u.test(value)) result[key] = value;
      if (result[key]) break;
    }
  }
  return result;
}

export async function readApplicationPdf(file) {
  if (!/\.pdf$/i.test(file.name) || file.size > 25 * 1024 * 1024) throw new Error("Expected a PDF under 25 MB");
  const pdfjs = await import(library + "pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = library + "pdf.worker.min.mjs";
  const task = pdfjs.getDocument({data: new Uint8Array(await file.arrayBuffer()), isEvalSupported:false, stopAtErrors:true});
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const [widgets, text] = await Promise.all([page.getAnnotations(), page.getTextContent()]);
    const lines = [];
    let line = "";
    for (const item of text.items) {
      if (!("str" in item)) continue;
      line += item.str + " ";
      if (item.hasEOL) {
        lines.push(line);
        line = "";
      }
    }
    if (line) lines.push(line);
    const emergency = lines.findIndex(line => /in case of emergency/i.test(line));
    return extractApplicationFields(widgets, emergency < 0 ? lines : lines.slice(0, emergency));
  } finally {
    await task.destroy();
  }
}
