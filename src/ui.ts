import type {
  UIToPluginMessage,
  PluginToUIMessage,
  CollectionSummary,
  ExportStats,
} from './types.ts'

type State =
  | { kind: 'loading' }
  | { kind: 'home'; collections: CollectionSummary[]; fileName: string }
  | { kind: 'result'; json: string; stats: ExportStats; warnings: string[]; fileName: string; collections: CollectionSummary[] }
  | { kind: 'error'; message: string }

let state: State = { kind: 'loading' }

// --- DOM refs ---
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const homeEl = document.querySelector('section.home') as HTMLElement
const resultEl = document.querySelector('section.result') as HTMLElement
const errorEl = document.querySelector('section.error') as HTMLElement

// --- Messaging ---
function postToPlugin(msg: UIToPluginMessage) {
  parent.postMessage({ pluginMessage: msg }, '*')
}

window.addEventListener('message', (event) => {
  const msg = event.data.pluginMessage as PluginToUIMessage | undefined
  if (!msg) return
  handlePluginMessage(msg)
})

function handlePluginMessage(msg: PluginToUIMessage) {
  if (msg.type === 'collections') {
    if (msg.collections.length === 0) {
      setState({ kind: 'error', message: 'No variables found in this file.' })
    } else {
      setState({ kind: 'home', collections: msg.collections, fileName: msg.fileName })
    }
  } else if (msg.type === 'export-result') {
    setState({
      kind: 'result',
      json: msg.json,
      stats: msg.stats,
      warnings: msg.warnings,
      fileName: msg.fileName,
      collections: state.kind === 'home' || state.kind === 'result' ? state.collections : [],
    })
  } else if (msg.type === 'error') {
    setState({ kind: 'error', message: msg.message })
  }
}

// --- State transitions ---
function setState(next: State) {
  state = next
  render()
}

// --- Render ---
function render() {
  homeEl.hidden = true
  resultEl.hidden = true
  errorEl.hidden = true

  if (state.kind === 'loading') {
    return
  }
  if (state.kind === 'home') {
    renderHome(state.collections)
    homeEl.hidden = false
  } else if (state.kind === 'result') {
    renderResult(state.json, state.stats, state.warnings)
    resultEl.hidden = false
  } else if (state.kind === 'error') {
    $('errorMsg').textContent = state.message
    errorEl.hidden = false
  }
}

function renderHome(collections: CollectionSummary[]) {
  const totalVars = collections.reduce((sum, c) => sum + c.varCount, 0)
  $('summary').textContent = `Found ${collections.length} collection${collections.length === 1 ? '' : 's'}, ${totalVars} variable${totalVars === 1 ? '' : 's'}.`

  const list = $('collectionList') as HTMLUListElement
  list.innerHTML = ''
  for (const c of collections) {
    const li = document.createElement('li')
    const lbl = document.createElement('label')
    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.checked = true
    cb.value = c.id
    cb.dataset.collection = '1'
    lbl.append(cb)
    const nameSpan = document.createElement('span')
    nameSpan.textContent = c.name
    lbl.append(nameSpan)
    const meta = document.createElement('span')
    meta.className = 'meta'
    meta.textContent = `${c.varCount} vars · ${c.modeCount} mode${c.modeCount === 1 ? '' : 's'}`
    lbl.append(meta)
    li.append(lbl)
    list.append(li)
  }

  updateExportButton()
}

function renderResult(json: string, stats: ExportStats, warnings: string[]) {
  $('resultSummary').textContent = `✓ Exported ${stats.tokenCount} token${stats.tokenCount === 1 ? '' : 's'} · ${stats.collectionCount} collection${stats.collectionCount === 1 ? '' : 's'} · ${stats.modeCount} mode${stats.modeCount === 1 ? '' : 's'} · ${stats.sizeKB} KB`

  const warnEl = $('warningsLine') as HTMLElement
  if (warnings.length === 0) {
    warnEl.hidden = true
  } else {
    warnEl.hidden = false
    warnEl.innerHTML = ''
    const summary = document.createElement('span')
    summary.textContent = `⚠ ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`
    warnEl.append(summary)
    const details = document.createElement('ul')
    for (const w of warnings) {
      const li = document.createElement('li')
      li.textContent = w
      details.append(li)
    }
    warnEl.append(details)
  }
  $('preview').textContent = json
}

function updateExportButton() {
  const checkboxes = document.querySelectorAll<HTMLInputElement>('input[data-collection]')
  const checked = Array.from(checkboxes).filter((cb) => cb.checked)
  const btn = $('exportBtn') as HTMLButtonElement
  btn.disabled = checked.length === 0
  btn.textContent = checked.length === 0
    ? 'Select at least one collection'
    : checked.length === checkboxes.length
      ? 'Export all'
      : `Export selected (${checked.length})`
}

// --- Event wiring ---
$('collectionList').addEventListener('change', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') updateExportButton()
})

$('exportBtn').addEventListener('click', () => {
  const ids = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[data-collection]:checked'),
  ).map((cb) => cb.value)
  postToPlugin({ type: 'export', collectionIds: ids })
})

$('backBtn').addEventListener('click', () => {
  if (state.kind === 'result') {
    setState({ kind: 'home', collections: state.collections, fileName: state.fileName })
  }
})

$('closeBtn').addEventListener('click', () => {
  postToPlugin({ type: 'close' })
})

// Request collections on load
postToPlugin({ type: 'list-collections' })

// --- Copy ---
$('copyBtn').addEventListener('click', async () => {
  if (state.kind !== 'result') return
  const btn = $('copyBtn') as HTMLButtonElement
  try {
    await navigator.clipboard.writeText(state.json)
    flash(btn, 'Copied ✓', 2000)
  } catch {
    flash(btn, 'Copy failed — use Download', 3000)
  }
})

// --- Download ---
$('downloadBtn').addEventListener('click', () => {
  if (state.kind !== 'result') return
  const btn = $('downloadBtn') as HTMLButtonElement
  try {
    const blob = new Blob([state.json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${sanitizeFileName(state.fileName)}-tokens.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    flash(btn, 'Download failed — use Copy', 3000)
  }
})

function flash(btn: HTMLButtonElement, text: string, ms: number) {
  const original = btn.textContent
  btn.textContent = text
  btn.disabled = true
  setTimeout(() => {
    btn.textContent = original
    btn.disabled = false
  }, ms)
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-]+/g, '_').replace(/^_+|_+$/g, '') || 'figma'
}
