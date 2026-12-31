const LABELS = {
  price       : 'Price per MWh',
  emissions   : 'Emissions per kWh',
  demand      : 'Demand',
  generation  : 'Generation',
  fossils     : 'Fossil fuels',
  renewables  : 'Renewables',
  others      : 'Other sources',
  transfers   : 'Net cross-border flow',
  coal        : 'Coal',
  gas         : 'Gas',
  solar       : 'Solar',
  wind        : 'Wind',
  hydro       : 'Hydroelectric',
  hydroelectric : 'Hydroelectric',
  nuclear     : 'Nuclear',
  biomass     : 'Biomass',
  oil         : 'Oil',
  battery     : 'Battery storage',
  canada      : 'Canada',
  mexico      : 'Mexico',
  belgium     : 'Belgium',
  denmark     : 'Denmark',
  france      : 'France',
  ireland     : 'Ireland',
  netherlands : 'Netherlands',
  norway      : 'Norway',
  pumped      : 'Pumped storage',
}

const KEY_MARGIN = 16
const REFRESH_INTERVAL = 30 * 60 * 1000
const REFRESH_OFFSET = (document.body.classList.contains('us-grid') ? 20 : 2) * 60 * 1000

const IDS_TO_UPDATE = [
  'status',
  'latest',
  'ercot',
  'tab-panel-day',
  'tab-panel-week',
  'tab-panel-year',
  'tab-panel-all',
  'us-summary',
  'transition'
]

let key    = document.createElement('div')
let dialog = document.querySelector('dialog')
let delay  = Math.random() * 60000
let parser = new DOMParser()
let activeSample = null
let refreshRequest = 0
const inspectedSamples = new WeakMap()

document.addEventListener('visibilitychange', update)
document.body.addEventListener('click', handleClick)
window.addEventListener('resize', positionGraphKey)

let tabList = document.querySelector('[role="tablist"]')

const historyZone = document.getElementById('history-zone')
historyZone?.addEventListener('change', () => {
  hideGraphKey()
  applyHistoryZone()
})

function applyHistoryZone() {
  if (!historyZone) return

  document.querySelectorAll('#history [data-zone-times]').forEach(node => {
    const label = node.dataset.zoneTimes.split('|')[historyZone.selectedIndex]
    if (!label) return
    if (node.hasAttribute('data-time')) {
      node.dataset.time = label
    } else {
      node.textContent = label
    }
  })
}

if (tabList) {
  const linkedTab = getTabFromHash(tabList)
  let initialTab = linkedTab
    || tabList.querySelector('[aria-selected="true"]')
    || tabList.firstElementChild

  selectTab(tabList, initialTab)
  applyHistoryZone()
  tabList.addEventListener('click', handleTabClick)
  tabList.addEventListener('keydown', handleTabKeyDown)
  window.addEventListener('hashchange', handleTabHashChange)

  if (linkedTab) {
    requestAnimationFrame(() => tabList.scrollIntoView({block: 'start'}))
  }
}

addGraphListeners()
showStaleObservations()
scheduleUpdate()

// The site is static, so observation age must also advance between deployments.
function showStaleObservations() {
  const now = Date.now()

  document.querySelectorAll('[data-stale-at]').forEach(status => {
    status.hidden = now < Number(status.dataset.staleAt) * 1000
  })
}

// Adds the listeners to the graphs
function addGraphListeners() {
  document.querySelectorAll('.pie-chart').forEach(pieChart => {
    pieChart.addEventListener('pointerover', handlePieEnter)
    pieChart.addEventListener('pointerout', handlePieLeave)
    pieChart.addEventListener('click', handlePieEnter)
  })

  document.querySelectorAll('.graph').forEach(bindGraph)
}

function bindGraph(graph) {
  const plot = graph.querySelector('svg')
  if (!plot) return
  plot.addEventListener('pointerover', handleGraphPointer)
  plot.addEventListener('pointerleave', handleGraphLeave)
  plot.addEventListener('click', handleGraphPointer)

  if (!graph.dataset.chartLabel) return
  graph.addEventListener('focus', handleGraphFocus)
  graph.addEventListener('blur', handleGraphLeave)
  graph.addEventListener('keydown', handleGraphKeys)

  const card = graph.parentElement
  if (!card.matches('.us-history-plots > div') || card.querySelector('.chart-expand')) return

  const expand = document.createElement('button')
  expand.type = 'button'
  expand.className = 'chart-expand'
  expand.setAttribute('aria-haspopup', 'dialog')
  expand.setAttribute('aria-label', 'Expand ' + graph.dataset.chartLabel)
  expand.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">' +
    '<path d="M2 6V2h4 M10 2h4v4 M14 10v4h-4 M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Expand'
  expand.addEventListener('click', () => expandGraph(graph, expand))
  graph.before(expand)
}

// Keep the original card in place so the page and the selected period stay put.
function expandGraph(graph, expand) {
  hideGraphKey()
  const card = graph.parentElement
  const view = document.createElement('dialog')
  view.className = 'chart-view'
  view.setAttribute('aria-labelledby', 'chart-view-title')
  view.setAttribute('closedby', 'any')

  const title = document.createElement('h2')
  title.id = 'chart-view-title'
  title.textContent = graph.dataset.chartLabel
  const period = tabList.querySelector('[aria-selected="true"]').getAttribute('aria-label')
  const context = document.createElement('small')
  context.textContent = period
  if (historyZone && !historyZone.parentElement.hidden) {
    context.textContent += ' · ' + historyZone.selectedOptions[0].textContent + ' time'
  }
  title.append(context)

  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = 'Close'
  close.addEventListener('click', () => view.close())

  const chart = graph.cloneNode(true)
  chart.autofocus = true
  inspectedSamples.set(chart, inspectedSamples.get(graph))
  view.append(title, close, chart)
  for (const note of card.querySelectorAll(':scope > p')) {
    view.append(note.cloneNode(true))
  }
  card.append(view)
  bindGraph(chart)
  view.addEventListener('close', () => {
    inspectedSamples.set(graph, inspectedSamples.get(chart))
    hideGraphKey()
    view.remove()
    expand.focus({ preventScroll: true })
  })
  view.showModal()
}


// Handles a click by showing a help dialog if appropriate
function handleClick(e) {
  if (activeSample && !e.target.closest('.graph, .chart-view, .chart-expand')) hideGraphKey()
  let help = e.target.dataset.help

  if (help && dialog) {
    dialog.children[0].textContent = e.target.parentNode.textContent
    dialog.children[2].innerHTML = help
    dialog.showModal()
  }
}

function handlePieEnter(event) {
  updatePieChartKey(event, true)
}

function handlePieLeave(event) {
  if (event.pointerType !== 'touch') {
    updatePieChartKey(event, false)
  }
}

// Updates a pie chart key
function updatePieChartKey(e, showDetails) {
  if (e.target.matches('path[data-power]')) {
    let sourceNode = e.target.parentNode
    let source     = 'generation'
    let pieChart   = sourceNode.parentNode

    if (showDetails) {
      sourceNode = e.target
      source     = e.target.getAttribute('class')
    }

    let nodes = pieChart.querySelectorAll('div,span')

    nodes[1].textContent = LABELS[source] || source
    nodes[2].className   = source
    nodes[4].textContent = sourceNode.dataset.power
    nodes[6].textContent = sourceNode.dataset.percentage
  }
}

// Selects a tab
function selectTab(tabList, tab, updateHash = false) {
  hideGraphKey()
  if (!tabList || !tab) {
    return
  }

  for (let node of tabList.children) {
    let selected = (node === tab)

    node.setAttribute('aria-selected', (selected ? 'true' : 'false'))
    node.tabIndex = (selected ? 0 : -1)

    const panel = document.getElementById(node.getAttribute('aria-controls'))

    if (panel) {
      panel.hidden = !selected
      panel.style.display = (selected ? 'grid' : 'none')
    }
  }

  if (historyZone) {
    historyZone.parentElement.hidden = !['past-day', 'past-week'].includes(tab.dataset.period)
  }

  if (updateHash && tab.dataset.period) {
    window.history.replaceState(null, '', '#' + tab.dataset.period)
  }
}

// Finds a range tab from a shareable URL fragment.
function getTabFromHash(tabList) {
  let period = window.location.hash.substring(1)

  for (let tab of tabList.children) {
    if (tab.dataset.period === period) {
      return tab
    }
  }

  return null
}

// Updates the selected range when a shared period URL is opened.
function handleTabHashChange() {
  let tab = getTabFromHash(tabList)

  if (tab) {
    selectTab(tabList, tab)
    tabList.scrollIntoView({block: 'start'})
  }
}

// Handles a click on a tab
function handleTabClick(e) {
  const tab = e.target.closest('[role="tab"]')

  if (tab?.parentNode === this) {
    selectTab(this, tab, true)
  }
}

// Handles a key down on a tab
function handleTabKeyDown(e) {
  let tabs  = Array.from(this.children)
  let count = tabs.length
  let index = tabs.indexOf(e.target)

  switch (e.key) {
    case 'ArrowLeft':  index = (index + count - 1) % count; break
    case 'ArrowRight': index = (index + 1) % count;         break
    case 'Home':       index = 0;                           break
    case 'End':        index = count - 1;                   break
    default:           return
  }

  e.preventDefault()
  selectTab(this, tabs[index], true)
  tabs[index].focus()
}

function handleGraphPointer(event) {
  if (event.target.matches('rect[data-values]')) {
    showGraphKey(event.target)
  } else if (event.type === 'pointerover' && !event.currentTarget.closest('.chart-view')) {
    hideGraphKey()
  }
}

function handleGraphLeave(event) {
  if (event.pointerType !== 'touch' && !event.currentTarget.closest('.chart-view')) {
    hideGraphKey()
  }
}

function handleGraphFocus(event) {
  const graph = event.currentTarget
  const samples = graph.querySelectorAll('rect[data-values]')
  const index = inspectedSamples.get(graph) ?? samples.length - 1

  if (samples[index]) {
    showGraphKey(samples[index], true)
  }
}

function handleGraphKeys(event) {
  const graph = event.currentTarget
  const samples = graph.querySelectorAll('rect[data-values]')
  let index = inspectedSamples.get(graph) ?? samples.length - 1

  switch (event.key) {
    case 'ArrowLeft':  index = Math.max(0, index - 1); break
    case 'ArrowRight': index = Math.min(samples.length - 1, index + 1); break
    case 'Home': index = 0; break
    case 'End': index = samples.length - 1; break
    case 'Escape':
      if (!graph.closest('.chart-view')) hideGraphKey()
      return
    default: return
  }

  if (samples[index]) {
    event.preventDefault()
    showGraphKey(samples[index], true)
  }
}

// Shows an actual reported sample for mouse, touch or keyboard inspection.
function showGraphKey(sample, announce = false) {
  const graph = sample.closest('.graph')

  if (!graph) {
    return
  }

  let transfers = graph.dataset.transfers === 'true'
  let prefix    = graph.dataset.prefix
  let suffix    = graph.dataset.suffix
  let classes   = graph.dataset.chartSeries?.split(' ') ?? Array.from(graph.querySelectorAll('polyline')).map(
    series => series.className.baseVal
  )
  let values    = sample.dataset.values.split(' ')

  if (activeSample && activeSample !== sample) {
    activeSample.removeAttribute('data-active')
  }
  activeSample = sample
  sample.setAttribute('data-active', '')
  if (graph.dataset.chartLabel) {
    inspectedSamples.set(graph, Array.from(graph.querySelectorAll('rect[data-values]')).indexOf(sample))
  }

  let time = document.createElement('div')
  time.append(sample.dataset.time)

  let table = document.createElement('table')
  table.className = 'sources' + (transfers ? ' transfers' : '')

  let body  = table.createTBody()
  const spoken = [sample.dataset.time]

  for (let i = 0; i < values.length; i ++) {
    let isNegative = values[i].substring(0,1) === '-'

    let row = body.insertRow()
    row.insertCell().className = classes[i]
    const label = LABELS[classes[i]] ?? classes[i]
    const value = (
      (isNegative ? '\u2212' : '')
      + prefix
      + values[i].substring(isNegative ? 1 : 0)
      + suffix
    )
    row.insertCell().textContent = label
    row.insertCell().textContent = value
    spoken.push(label + ' ' + value)
  }

  key.setAttribute('aria-hidden', 'true')
  key.replaceChildren(time, table)
  if (key.parentElement !== graph) {
    graph.append(key)
    positionGraphKey()
  }

  if (announce) {
    const summary = graph.querySelector('.us-chart-summary')

    if (summary) {
      summary.textContent = spoken.join('. ')
    }
  }
}

// Leave the whole plot visible. Narrow cards and the expanded view have a
// dedicated grid cell for the readings, so they never need an overlay.
function positionGraphKey() {
  const graph = key.parentElement
  if (!graph) return
  delete key.dataset.side
  if (graph.closest('.chart-view')) return

  const bounds = graph.getBoundingClientRect()
  const space = key.offsetWidth + 2 * KEY_MARGIN
  if (document.documentElement.clientWidth - bounds.right >= space) {
    key.dataset.side = 'right'
  } else if (bounds.left >= space) {
    key.dataset.side = 'left'
  }
}

// Hides the graph key
function hideGraphKey() {
  activeSample?.removeAttribute('data-active')
  activeSample = null
  key.remove()
}

// Check after the scheduled build, adding up to a minute of visitor-specific
// delay to spread requests out. U.S. builds start at :17 and :47 UTC.
function scheduleUpdate() {
  setTimeout(
    update,
    (
      REFRESH_INTERVAL
      + REFRESH_OFFSET
      - (Date.now() % REFRESH_INTERVAL)
      + delay
    ) % REFRESH_INTERVAL
  )
}

// Updates the user interface. The 'unscheduled' flag is used for updates
// triggered when the page becomes visible again after updates were suspended
// while the page was not visible.
function update(unscheduled) {
  showStaleObservations()

  let time = Math.floor(Date.now() / REFRESH_INTERVAL)

  if (
    unscheduled
    && (Date.now() % REFRESH_INTERVAL) < (REFRESH_OFFSET + delay)
  ) {
    time --
  }

  if (document.visibilityState === 'visible') {
    const request = ++refreshRequest

    fetch('?v=' + time)
      .then(response => response.ok ? response.text() : '')
      .then(html => {
        if (!html || request !== refreshRequest || document.visibilityState !== 'visible') {
          return
        }

        const updatedDocument = parser.parseFromString(html, 'text/html')

        IDS_TO_UPDATE.forEach(id => {
          const currentNode = document.getElementById(id)
          const updatedNode = updatedDocument.getElementById(id)

          if (currentNode && updatedNode && !currentNode.contains(document.activeElement)) {
            if (currentNode.contains(activeSample)) {
              hideGraphKey()
            }
            // Preserve expanded notes while still replacing their text and all readings.
            for (const note of currentNode.querySelectorAll('details.read-more[open][id]')) {
              const next = updatedDocument.getElementById(note.id)
              if (next?.matches('details.read-more') && updatedNode.contains(next)) next.open = true
            }
            currentNode.replaceChildren(...updatedNode.children)
          }
        })

        applyHistoryZone()
        addGraphListeners()
        showStaleObservations()
      })
      .catch(() => {
        // Retain the last downloaded observations when the connection fails.
      })
  }

  if (!unscheduled) {
    scheduleUpdate()
  }
}
