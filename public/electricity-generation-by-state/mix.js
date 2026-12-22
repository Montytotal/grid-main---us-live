// Enhance the static tables in place. No search terms leave the page.
(() => {
  const list = document.getElementById('states')
  const state = document.getElementById('state')
  const source = document.getElementById('source-choice')
  const hint = document.getElementById('hint')
  const initialHint = hint.textContent
  const normalize = text => text.toUpperCase().replace(/[.,]/g, '').trim().replace(/\s+/g, ' ')
  function readArea(node) {
    const summary = node.querySelector('summary')
    const name = normalize(summary.querySelector('strong').textContent)
    const label = summary.querySelector('span')
    const value = summary.querySelector('b')
    const leader = label.textContent
    const total = Number(node.dataset.total)
    const fuels = new Map()
    for (const row of node.querySelectorAll('tbody tr')) {
      const [fuel, gwh, share] = Array.from(row.cells, cell => cell.textContent)
      const amount = Number(gwh.replaceAll(',', '').replace('−', '-'))
      const ratio = Number.isFinite(amount) && total > 0 ? amount / total : null
      fuels.set(fuel, { ratio, share })
    }
    return { node, name, label, value, leader, fuels, total, title: summary.querySelector('strong').textContent }
  }
  const states = Array.from(list.querySelectorAll('details'), readArea)

  function filter() {
    let query = normalize(state.value)
    if (['WASHINGTON DC', 'WASHINGTONDC', 'D C'].includes(query)) query = 'DC'
    const exact = states.find(s => s.node.id === query || s.name === query)
    const matches = states.filter(s => exact ? s === exact : s.name.includes(query))
    for (const item of states) {
      item.node.hidden = !matches.includes(item)
      item.node.open = matches.length === 1 && !item.node.hidden
    }
    const n = matches.length
    document.getElementById('count').textContent = n === states.length
      ? '50 states and DC' : n + (n === 1 ? ' match' : ' matches')
    document.getElementById('empty').hidden = n !== 0
  }

  function compare() {
    const fuel = source.value
    for (const item of states) {
      const key = fuel || item.leader
      // Only sources reported as zero in both years are omitted by the renderer.
      // An explicit unavailable value stays distinct and sorts below zero.
      const result = item.fuels.get(key) ?? { ratio: 0, share: '0.0%' }
      item.label.textContent = key
      item.value.textContent = result.share
      item.value.style.setProperty('--share', (result.ratio ?? 0) * 100 + '%')
      item.ratio = result.ratio
    }
    const order = states.slice()
    if (fuel) order.sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1))
    list.append(...order.map(item => item.node))
    hint.textContent = fuel
      ? fuel + ' share of 2025 net generation, highest first. Bars run from 0 to 100%. Unavailable shares appear last.'
      : initialHint
  }

  state.addEventListener('input', filter)
  source.addEventListener('change', compare)
  document.getElementById('reset').addEventListener('click', () => {
    state.value = ''
    source.value = ''
    compare()
    filter()
    state.focus()
  })
  compare()
  filter()
  document.getElementById('tools').hidden = false
})()
