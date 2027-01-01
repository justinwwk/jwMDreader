"use strict";

const source = document.querySelector("#source");
const preview = document.querySelector("#preview");
const renderedView = document.querySelector("#rendered-view");
const viewHint = document.querySelector("#view-hint");
const textView = document.querySelector("#text-view");
const markdownView = document.querySelector("#markdown-view");
const openButton = document.querySelector("#open");
const saveButton = document.querySelector("#save");
const fileInput = document.querySelector("#file-input");
const filenameLabel = document.querySelector("#filename");
const status = document.querySelector("#status");

const markdown = window.markdownit();
const converter = new window.TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
});
converter.use(window.turndownPluginGfm.gfm);
converter.addRule("strikethrough", {
  filter: ["del", "strike", "s"],
  replacement: (content) => `~~${content}~~`,
});

// Keep image URLs in the document without loading external assets.
markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const escape = markdown.utils.escapeHtml;
  const alt = renderer.renderInlineAsText(token.children, options, env);
  const url = token.attrGet("src");
  const title = token.attrGet("title") || "";
  return `<span class="image-reference" contenteditable="false" data-image-url="${escape(url)}" data-image-alt="${escape(alt)}" data-image-title="${escape(title)}">${escape(alt || "Image")}</span>`;
};
converter.addRule("imageReference", {
  filter: (node) => node.hasAttribute("data-image-url"),
  replacement: (_content, node) => {
    const alt = node.dataset.imageAlt.replace(/[\\[\]]/g, "\\$&");
    const title = node.dataset.imageTitle.replace(/[\\"]/g, "\\$&");
    return `![${alt}](<${node.dataset.imageUrl}>${title ? ` "${title}"` : ""})`;
  },
});

const fileTypes = [{
  description: "Markdown and text files",
  accept: { "text/markdown": [".md", ".markdown", ".mdown", ".mkd"], "text/plain": [".txt"] },
}];
const fileExtensions = Object.values(fileTypes[0].accept).flat();

let filename = "welcome.md";
let fileHandle = null;
let newline = "\n";
let hasBom = false;
let busy = false;
let inPreview = false;
let originalLines = [];
let originalBlocks = [];
let unrenderedSource = "";

source.value = [
  "# Welcome to jwMDreader",
  "",
  "Open a Markdown file or start editing this one.",
  "",
  "- Use **Text** to edit the Markdown source.",
  "- Use **Markdown** to edit the formatted document.",
  "- Click **Save** to keep your changes.",
  "",
].join("\n");
let savedSource = source.value;

function setStatus(message = "", isError = false) {
  status.textContent = message || (source.value !== savedSource ? "Unsaved changes" : "");
  status.dataset.error = String(isError);
}

function setBusy(value) {
  busy = value;
  openButton.disabled = value;
  saveButton.disabled = value;
}

function previewNodes() {
  return Array.from(preview.childNodes).filter(
    (node) => node.nodeType !== Node.TEXT_NODE || node.textContent.trim() !== "",
  );
}

function renderPreview() {
  originalLines = source.value.split("\n");
  const env = {};
  const tokens = markdown.parse(source.value, env);
  preview.innerHTML = markdown.renderer.render(tokens, markdown.options, env);
  const ranges = tokens.filter((token) => token.level === 0 && token.map);
  const nodes = previewNodes();
  unrenderedSource = nodes.length ? "" : source.value.trimEnd();
  originalBlocks = ranges.length === nodes.length
    ? ranges.map(({ map: [start, end] }, index) => {
      // Token ranges for some blocks include the blank lines after them.
      while (end > start && !originalLines[end - 1]?.trim()) end--;
      return { start, end, node: nodes[index], html: nodes[index].outerHTML };
    })
    : [];
}

function toMarkdown(nodes) {
  const content = document.createElement("div");
  nodes.forEach((node) => content.append(node.cloneNode(true)));
  for (const cell of content.querySelectorAll("th[style], td[style]")) {
    if (cell.style.textAlign) cell.setAttribute("align", cell.style.textAlign);
  }
  return converter.turndown(content);
}

function updateSource() {
  const nodes = previewNodes();
  if (!originalBlocks.length) {
    source.value = [unrenderedSource, toMarkdown(nodes)].filter(Boolean).join("\n\n");
    setStatus();
    return;
  }

  // Retained DOM blocks anchor edits to their original source lines.
  const blockIndices = new Map(originalBlocks.map((block, index) => [block.node, index]));
  const edits = [];
  let previousBlock = 0;
  let previousNode = 0;

  function captureGap(blockIndex, nodeIndex) {
    if (previousBlock === blockIndex && previousNode === nodeIndex) return;
    const start = originalBlocks[previousBlock]?.start ?? originalBlocks.at(-1).end;
    const end = previousBlock < blockIndex ? originalBlocks[blockIndex - 1].end : start;
    const before = originalLines[start - 1]?.trim();
    const after = originalLines[end]?.trim();
    const replacement = toMarkdown(nodes.slice(previousNode, nodeIndex));
    const lines = replacement
      ? [before ? "" : null, replacement, after ? "" : null].filter((line) => line !== null)
      : before && after ? [""] : [];
    edits.push({ start, end, lines });
  }

  for (const [index, node] of nodes.entries()) {
    const blockIndex = blockIndices.get(node);
    if (blockIndex === undefined || blockIndex < previousBlock) continue;

    captureGap(blockIndex, index);
    const { start, end, html } = originalBlocks[blockIndex];
    if (html !== node.outerHTML) edits.push({ start, end, lines: [toMarkdown([node])] });
    previousBlock = blockIndex + 1;
    previousNode = index + 1;
  }
  captureGap(originalBlocks.length, nodes.length);

  const lines = originalLines.slice();
  for (const edit of edits.reverse()) {
    lines.splice(edit.start, edit.end - edit.start, ...edit.lines);
  }
  source.value = lines.join("\n");
  setStatus();
}

function setView(showPreview) {
  if (showPreview && !inPreview) renderPreview();
  inPreview = showPreview;
  source.hidden = showPreview;
  renderedView.hidden = !showPreview;
  textView.setAttribute("aria-pressed", String(!showPreview));
  markdownView.setAttribute("aria-pressed", String(showPreview));
  viewHint.textContent = showPreview
    ? "Edit the formatted document or drop a Markdown file to open it."
    : "Edit the source or drop a Markdown file to open it.";
}

async function loadFile(file, handle = null) {
  const decoded = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await file.arrayBuffer());
  if (source.value !== savedSource && !window.confirm("Discard unsaved changes and open another file?")) return;

  hasBom = decoded.startsWith("\uFEFF");
  const content = hasBom ? decoded.slice(1) : decoded;
  newline = content.match(/\r\n|\n|\r/)?.[0] ?? "\n";
  savedSource = content.replace(/\r\n?/g, "\n");
  source.value = savedSource;
  filename = file.name;
  fileHandle = handle;
  filenameLabel.textContent = filename;
  filenameLabel.title = filename;
  document.title = `${filename} · jwMDreader`;
  if (inPreview) renderPreview();
  setStatus("File opened");
}

async function openFile() {
  if (busy) return;
  if (typeof window.showOpenFilePicker !== "function") {
    fileInput.click();
    return;
  }

  setBusy(true);
  try {
    const [handle] = await window.showOpenFilePicker({ types: fileTypes });
    await loadFile(await handle.getFile(), handle);
  } catch (error) {
    if (error.name === "SecurityError") fileInput.click();
    else if (error.name !== "AbortError") setStatus("Could not open the file.", true);
  } finally {
    setBusy(false);
  }
}

async function openSelectedFile(file, handlePromise) {
  if (busy) return;

  setBusy(true);
  try {
    const handle = await handlePromise?.catch(() => null);
    if (handle?.kind === "directory") {
      setStatus("Drop a Markdown file.", true);
      return;
    }
    await loadFile(file, handle);
  } catch {
    setStatus("Could not open the file.", true);
  } finally {
    setBusy(false);
  }
}

function downloadFile(blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function saveFile() {
  if (busy) return;
  setBusy(true);
  const snapshot = source.value;
  const blob = new Blob([hasBom ? "\uFEFF" : "", snapshot.replaceAll("\n", newline)], {
    type: "text/markdown;charset=utf-8",
  });

  try {
    let handle = fileHandle;
    try {
      if (!handle && typeof window.showSaveFilePicker === "function") {
        handle = await window.showSaveFilePicker({ suggestedName: filename, types: fileTypes });
      }
      if (handle) {
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
      }
    } catch (error) {
      if (error.name !== "SecurityError" && error.name !== "NotAllowedError") throw error;
      handle = null;
    }

    if (handle) {
      fileHandle = handle;
      filename = handle.name;
      filenameLabel.textContent = filename;
      filenameLabel.title = filename;
      document.title = `${filename} · jwMDreader`;
    } else {
      downloadFile(blob);
    }

    savedSource = snapshot;
    setStatus(source.value === savedSource ? (handle ? "Saved" : "Download started") : "");
  } catch (error) {
    if (error.name !== "AbortError") setStatus("Could not save the file.", true);
  } finally {
    setBusy(false);
  }
}

textView.addEventListener("click", () => setView(false));
markdownView.addEventListener("click", () => setView(true));
source.addEventListener("input", () => setStatus());
preview.addEventListener("input", updateSource);
preview.addEventListener("click", (event) => {
  if (event.target.closest("a")) event.preventDefault();
});
preview.addEventListener("paste", (event) => {
  event.preventDefault();
  document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
});
preview.addEventListener("drop", (event) => event.preventDefault());

const formatBar = document.querySelector("#format-bar");
formatBar.addEventListener("mousedown", (event) => {
  if (event.target.closest("button")) event.preventDefault();
});
formatBar.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button) {
    preview.focus();
    document.execCommand(button.dataset.command);
  }
});

openButton.addEventListener("click", openFile);
saveButton.addEventListener("click", saveFile);
fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  fileInput.value = "";
  if (file) openSelectedFile(file);
});

document.addEventListener("dragover", (event) => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = busy ? "none" : "copy";
});

document.addEventListener("drop", (event) => {
  const { files, items, types } = event.dataTransfer;
  if (!types.includes("Files")) return;
  event.preventDefault();
  if (busy) return;

  if (files.length !== 1) {
    setStatus("Drop one Markdown file at a time.", true);
    return;
  }

  const file = files[0];
  if (!fileExtensions.some((extension) => file.name.toLowerCase().endsWith(extension))) {
    setStatus("Drop a Markdown or plain text file.", true);
    return;
  }

  // Request the file handle while the drop event still grants access to it.
  const item = Array.from(items).find((entry) => entry.kind === "file");
  openSelectedFile(file, item?.getAsFileSystemHandle?.());
});

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
  const key = event.key.toLowerCase();
  if (key === "o" || key === "s") {
    event.preventDefault();
    if (key === "o") openFile();
    else saveFile();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (source.value === savedSource) return;
  event.preventDefault();
  event.returnValue = true;
});
