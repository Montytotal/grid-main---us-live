// The complete table stays readable if scripting is disabled.
(() => {
  const body = document.querySelector('#rates tbody')
  const filter = document.getElementById('state')
  const order = document.getElementById('order')
  const rows = Array.from(body.rows, row => {
    const [name, price, previous] = Array.from(row.cells, cell => cell.textContent)
    return { row, name, code: row.dataset.code, price: Number(price), previous: Number(previous), growth: price / previous }
  })

  const compare = {
    name: (a, b) => a.name.localeCompare(b.name, 'en-US'),
    low: (a, b) => a.price - b.price,
    high: (a, b) => b.price - a.price,
    rise: (a, b) => b.growth - a.growth,
    fall: (a, b) => a.growth - b.growth
  }

  function showMatches() {
    const query = filter.value.trim().replaceAll('.', '').toUpperCase()
    const exact = rows.some(item => item.code === query)
    let visible = 0
    for (const { row, name, code } of rows) {
      row.hidden = exact ? code !== query : !name.toUpperCase().includes(query)
      if (!row.hidden) visible++
    }
    document.getElementById('count').textContent = visible === rows.length
      ? '50 states and DC'
      : visible + (visible === 1 ? ' match' : ' matches')
    document.getElementById('no-results').hidden = visible > 0
  }

  function sortRows() {
    const sorted = rows.slice().sort(compare[order.value])
    body.append(...sorted.map(item => item.row))
  }

  filter.addEventListener('input', showMatches)
  order.addEventListener('change', sortRows)
  document.getElementById('reset').addEventListener('click', () => {
    filter.value = ''
    showMatches()
    filter.focus()
  })
  showMatches()
  sortRows()
  document.getElementById('tools').hidden = false

  const calculator = document.getElementById('calculator')
  if (!calculator) return
  const area = document.getElementById('area')
  const usage = document.getElementById('usage')
  const national = {
    code: 'US', name: 'U.S. average',
    price: parseFloat(document.getElementById('us-2025').textContent),
    previous: parseFloat(document.getElementById('us-2024').textContent)
  }
  const rates = new Map([national, ...rows].map(item => [item.code, item]))
  if (rates.size !== 52 || rows.length !== 51) return
  for (const { name, code, price, previous } of rates.values()) {
    if (![price, previous].every(rate => Number.isFinite(rate) && rate > 0)) return
    area.add(new Option(name, code))
  }

  const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
  function estimate() {
    const value = usage.value.trim()
    const valid = /^(?:\d{1,6}|\d{1,3},\d{3})$/.test(value)
    usage.setAttribute('aria-invalid', String(!valid))
    document.getElementById('usage-error').hidden = valid
    document.getElementById('estimate').hidden = !valid
    if (!valid) return

    const kwh = Number(value.replace(',', ''))
    const { name, price, previous } = rates.get(area.value)
    // Multiply in hundredths of a cent, then round each bill to whole cents.
    const cents = rate => Math.round(kwh * Math.round(rate * 100) / 100)
    const total = cents(price)
    const last = cents(previous)
    const change = total === last ? 'No change'
      : dollars.format(Math.abs(total - last) / 100) + (total > last ? ' more' : ' less')
    document.getElementById('bill-basis').textContent =
      `${name} · ${kwh.toLocaleString('en-US')} kWh at ${price.toFixed(2)}¢/kWh in 2025`
    document.getElementById('bill-total').textContent = dollars.format(total / 100)
    document.getElementById('bill-change').textContent =
      `${change} vs. 2024 (${dollars.format(last / 100)} at ${previous.toFixed(2)}¢/kWh).`
  }

  // The grid gives small states the same target area as large ones.
  const layout = [
    'AK .. .. .. .. .. .. .. .. .. ME',
    '.. .. .. .. .. .. .. .. .. VT NH',
    'WA ID MT ND MN WI .. MI NY MA RI',
    'OR NV WY SD IA IL IN OH PA NJ CT',
    'CA UT CO NE MO KY WV DC MD DE ..',
    '.. AZ NM KS AR TN VA NC .. .. ..',
    '.. .. .. OK LA MS AL GA SC .. ..',
    'HI .. .. TX .. .. .. FL .. .. ..'
  ]
  const map = document.getElementById('price-map')
  const tiles = new Map()
  for (const [y, line] of layout.entries()) {
    for (const [x, code] of line.split(' ').entries()) {
      if (code === '..') continue
      if (!rates.has(code) || tiles.has(code)) return
      const { name, price } = rates.get(code)
      const tile = document.createElement('label')
      tile.style.gridArea = `${y + 1} / ${x + 1}`
      tile.className = 'tier-' + [15, 20, 25].filter(limit => price >= limit).length
      tile.title = `${name} (${code}), ${price.toFixed(2)}¢ per kWh`
      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.name = 'map-state'
      radio.value = code
      radio.setAttribute('aria-label', tile.title)
      const face = document.createElement('span')
      const rate = document.createElement('small')
      rate.textContent = price.toFixed(2)
      face.append(code, rate)
      tile.append(radio, face)
      map.append(tile)
      tiles.set(code, radio)
    }
  }
  if (tiles.size !== rows.length) return

  const runningCost = document.getElementById('running-cost')
  const costArea = document.getElementById('cost-area')
  const peer = document.getElementById('cost-peer')
  const device = document.getElementById('device')
  const appliance = document.getElementById('appliance')
  const ev = document.getElementById('ev')
  const costError = document.getElementById('cost-error')
  const results = document.getElementById('cost-results')
  const costRows = document.getElementById('cost-rows')
  const energy = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

  function costRow(code, annualKwh) {
    const { name, price } = rates.get(code)
    const row = document.createElement('div')
    const heading = document.createElement('strong')
    heading.textContent = name + ' · ' + price.toFixed(2) + '¢/kWh'
    const amounts = document.createElement('dl')
    const annualCost = annualKwh * price / 100
    for (const [period, cost] of [['Monthly', annualCost / 12], ['Yearly', annualCost]]) {
      const pair = document.createElement('div')
      const label = document.createElement('dt')
      const amount = document.createElement('dd')
      label.textContent = period
      amount.textContent = dollars.format(cost)
      pair.append(label, amount)
      amounts.append(pair)
    }
    row.append(heading, amounts)
    return row
  }

  function runningEstimate() {
    const isEV = device.value === 'ev'
    appliance.hidden = isEV
    ev.hidden = !isEV
    const fields = (isEV ? ev : appliance).querySelectorAll('input')
    let message = ''
    for (const field of fields) {
      const valid = field.value !== '' && field.validity.valid
      field.setAttribute('aria-invalid', String(!valid))
      if (!valid && !message) {
        const label = field.labels[0].textContent.trim()
        message = label + ' must be between ' + field.min + ' and ' + field.max + '.'
      }
    }
    costError.textContent = message
    costError.hidden = !message
    results.hidden = Boolean(message)
    if (message) return

    const value = id => document.getElementById(id).valueAsNumber
    const annualKwh = isEV
      ? value('miles') * value('intensity') / 100 * 12
      : value('watts') / 1000 * value('hours') * 365
    document.getElementById('energy-use').textContent =
      energy.format(annualKwh / 12) + ' kWh per month on average'
    costRows.replaceChildren(costRow(area.value, annualKwh))
    if (peer.value) costRows.append(costRow(peer.value, annualKwh))
  }

  function syncArea() {
    for (const [code, radio] of tiles) radio.checked = area.value === code
    costArea.value = area.value
    if (peer.value === area.value) peer.value = ''
    for (const option of peer.options) option.disabled = option.value === area.value
    estimate()
    runningEstimate()
  }

  for (const { name, code } of rates.values()) {
    const label = code === 'DC' ? 'Washington, DC' : name
    costArea.add(new Option(label, code))
    peer.add(new Option(label, code))
  }
  for (const field of runningCost.querySelectorAll('input')) {
    field.addEventListener('input', runningEstimate)
  }
  device.addEventListener('change', runningEstimate)
  peer.addEventListener('change', runningEstimate)
  costArea.addEventListener('change', () => {
    area.value = costArea.value
    syncArea()
  })
  map.addEventListener('change', event => {
    area.value = event.target.value
    syncArea()
  })
  area.addEventListener('change', syncArea)
  usage.addEventListener('input', estimate)
  const requestedState = new URLSearchParams(location.search).get('state')?.toUpperCase()
  if (rates.has(requestedState)) area.value = requestedState
  if (area.value !== 'US') peer.value = 'US'
  syncArea()
  calculator.hidden = false
  runningCost.hidden = false
  if (location.hash === '#calculator') calculator.scrollIntoView()
  if (location.hash === '#running-cost') runningCost.scrollIntoView()
})()
