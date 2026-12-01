for (const pre of document.querySelectorAll("pre")) {
  const copy = document.createElement("button");
  copy.textContent = "Copy example";
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Select and copy the example";
    }
  };
  pre.after(copy);
}
document.querySelector("form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget,
    output = form.querySelector("output"),
    button = form.querySelector("button");
  const data = new FormData(form);
  button.disabled = true;
  output.textContent = "Working…";
  try {
    const contact = form.id === "contact";
    let input = data.get("input");
    if (data.has("file")) {
      const file = data.get("file");
      if (file.size > 393216) throw Error("Maximum file size is 384 KiB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      input = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
    }
    const response = await fetch(
      contact ? "/public/contact" : "/public/render",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          contact
            ? Object.fromEntries(data)
            : {
                kind: form.dataset.kind,
                input,
                landscape: data.has("landscape"),
                watermark: data.get("watermark") || "",
              },
        ),
      },
    );
    if (!response.ok) throw Error((await response.json()).error);
    if (contact) {
      output.textContent = (await response.json()).message;
      form.reset();
      return;
    }
    const previous = output.dataset.blob;
    if (previous) URL.revokeObjectURL(previous);
    const url = URL.createObjectURL(await response.blob());
    output.dataset.blob = url;
    const link = document.createElement("a");
    link.href = url;
    link.download = "dockiln-" + form.dataset.kind + ".pdf";
    link.textContent = "Download PDF";
    output.replaceChildren(link);
  } catch (error) {
    output.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
