(() => {
  const DAYS = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
  const cards = document.getElementById("dayCards");
  const body = document.getElementById("generatedMenuBody");
  const output = document.getElementById("generatedMenu");
  const addBtn = document.getElementById("addDayBtn");
  const generateBtn = document.getElementById("generateTableBtn");
  const clearBtn = document.getElementById("clearDaysBtn");
  const pdfBtn = document.getElementById("printTableBtn");

  function nextUnusedDay(){
    const used = new Set([...cards.querySelectorAll("select[data-field='day']")].map(s=>s.value));
    return DAYS.find(d=>!used.has(d)) || "Friday";
  }

  function esc(value){
    return String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[ch]));
  }

  function addDay(day = nextUnusedDay(), values = {}){
    const card = document.createElement("section");
    card.className = "menu-day-card";
    card.innerHTML = `
      <div class="menu-day-head">
        <label><strong>Day</strong><br><select data-field="day">${DAYS.map(d=>`<option value="${d}"${d===day?" selected":""}>${d}</option>`).join("")}</select></label>
        <button type="button" class="secondary remove-day">Remove Day</button>
      </div>
      <div class="menu-day-fields">
        <label>Lunch<textarea data-field="lunch" placeholder="e.g. Hot Dogs & KD">${esc(values.lunch||"")}</textarea></label>
        <label>Supper<textarea data-field="supper" placeholder="e.g. Chicken drumsticks with mashed potatoes and vegetables">${esc(values.supper||"")}</textarea></label>
        <label class="dessert-field">Dessert<textarea data-field="dessert" placeholder="Sunday dessert">${esc(values.dessert||"")}</textarea></label>
        <label>Chore<textarea data-field="chore" placeholder="e.g. Wash kitchen fridge\nCut & seal lunch meat">${esc(values.chore||"")}</textarea></label>
      </div>`;
    cards.appendChild(card);

    const daySelect = card.querySelector("select[data-field='day']");
    const dessert = card.querySelector(".dessert-field");
    const syncDessert = () => dessert.hidden = daySelect.value !== "Sunday";
    daySelect.addEventListener("change", syncDessert);
    syncDessert();
    card.querySelector(".remove-day").addEventListener("click", ()=>card.remove());
  }

  function collect(){
    return [...cards.querySelectorAll(".menu-day-card")].map(card => {
      const get = name => card.querySelector(`[data-field='${name}']`).value.trim();
      const day = get("day");
      return {day, lunch:get("lunch"), supper:get("supper"), dessert:day === "Sunday" ? get("dessert") : "", chore:get("chore")};
    });
  }

  function valueHtml(value, fallback = "—"){
    return value ? esc(value) : `<span class="document-empty">${fallback}</span>`;
  }

  function sectionHtml(label, value){
    return `<section class="document-section"><div class="document-label">${esc(label)}</div><div class="document-value">${valueHtml(value)}</div></section>`;
  }

  function generate(){
    const rows = collect();
    if (!rows.length){ addDay(); return; }
    body.innerHTML = rows.map(r => {
      const mealCount = r.day === "Sunday" ? 3 : 2;
      const dessert = r.day === "Sunday" ? sectionHtml("Dessert", r.dessert) : "";
      return `<section class="document-day meals-${mealCount}">
        <div class="document-day-title">${esc(r.day)}</div>
        <div class="document-day-content">
          <div class="document-meals">
            ${sectionHtml("Lunch", r.lunch)}
            ${sectionHtml("Supper", r.supper)}
            ${dessert}
          </div>
          <div class="document-chore">
            <div class="document-label">Chore</div>
            <div class="document-value">${valueHtml(r.chore)}</div>
          </div>
        </div>
      </section>`;
    }).join("");
    output.hidden = false;
    output.scrollIntoView({behavior:"smooth", block:"start"});
  }

  function pdfFileName(){
    const stamp = KBRHDates.today();
    return `Weekend-Menu-Chores-${stamp}.pdf`;
  }

  function measureDay(doc, row, width, scale) {
    doc.setFont("times", "normal");
    doc.setFontSize(15.5 * scale);
    const wrap = value => doc.splitTextToSize(value || "—", width / 2 - 24);
    const meals = [["Lunch", wrap(row.lunch)], ["Supper", wrap(row.supper)]];
    if (row.day === "Sunday") meals.push(["Dessert", wrap(row.dessert)]);
    const chore = wrap(row.chore);
    const mealsHeight = meals.reduce((total, [,lines]) => total + 24 + lines.length * 18, 0);
    const choreHeight = 24 + chore.length * 18;
    return {day:row.day, meals, chore, height:(36 + Math.max(mealsHeight, choreHeight)) * scale};
  }

  function drawDay(doc, day, x, y, width, scale) {
    const divider = y + 28 * scale;
    const middle = x + width / 2;
    doc.setDrawColor(20,20,20);
    doc.setLineWidth(.8);
    doc.rect(x, y, width, day.height);
    doc.line(x, divider, x + width, divider);
    doc.line(middle, divider, middle, y + day.height);
    doc.setFont("times", "bold");
    doc.setFontSize(20 * scale);
    doc.text(day.day, middle, y + 20 * scale, {align:"center"});

    function drawBlock(label, lines, center, top) {
      doc.setFont("times", "bold");
      doc.setFontSize(16 * scale);
      doc.text(label, center, top + 16 * scale, {align:"center"});
      doc.setFont("times", "normal");
      doc.setFontSize(15.5 * scale);
      doc.text(lines, center, top + 36 * scale, {align:"center", lineHeightFactor:1.16});
      return top + (24 + lines.length * 18) * scale;
    }
    let mealTop = divider + 2 * scale;
    for (const [label, lines] of day.meals) mealTop = drawBlock(label, lines, x + width / 4, mealTop);
    drawBlock("Chore", day.chore, x + width * .75, divider + 2 * scale);
  }

  function generatePdf(){
    if(!window.jspdf || !window.jspdf.jsPDF){
      alert("PDF generator did not load. Refresh the page and try again.");
      return;
    }
    const rows = collect();
    if(!rows.length){
      alert("Add at least one day before generating the PDF.");
      return;
    }

    // Keep the on-screen preview in sync with exactly what is exported.
    generate();

    const {jsPDF} = window.jspdf;
    const doc = new jsPDF({orientation:"portrait", unit:"pt", format:"letter"});
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const marginX = 42;
    const marginTop = 42;
    const marginBottom = 42;
    const width = pageW - marginX * 2;
    const availableHeight = pageH - marginTop - marginBottom;
    let scale = 1;
    let days = rows.map(row => measureDay(doc, row, width, scale));
    const totalHeight = () => days.reduce((total, day) => total + day.height, 0);
    while (totalHeight() > availableHeight) {
      scale *= (availableHeight - 1) / totalHeight();
      days = rows.map(row => measureDay(doc, row, width, scale));
    }

    let y = marginTop;
    for (const day of days) {
      drawDay(doc, day, marginX, y, width, scale);
      y += day.height;
    }

    doc.save(pdfFileName());
  }

  addBtn.addEventListener("click", ()=>addDay());
  generateBtn.addEventListener("click", generate);
  clearBtn.addEventListener("click", ()=>{ cards.innerHTML=""; body.innerHTML=""; output.hidden=true; addDay("Friday"); });
  pdfBtn.addEventListener("click", generatePdf);

  addDay("Friday");
})();
