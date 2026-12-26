// Both dashboards and State prices share the same controls and local data.
(() => {
  const assets = new URL('.', document.currentScript.src)
  const dashboard = document.querySelector('#prices .dashboard-price-grid')
  const intro = document.querySelector('.price-intro')
  if (!dashboard && !intro) return

  const overview = document.createElement('div')
  overview.id = 'price-overview'
  overview.setAttribute('role', 'tabpanel')
  overview.setAttribute('aria-labelledby', 'price-overview-tab')
  if (dashboard) {
    dashboard.before(overview)
    overview.append(dashboard)
  } else {
    const sections = intro.parentElement.querySelectorAll(':scope > section')
    const heading = intro.querySelector('h1')
    intro.before(heading, overview)
    overview.append(intro, ...sections)
  }

  const tabs = document.createElement('div')
  tabs.id = 'price-tabs'
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', 'Electricity cost tools')
  tabs.innerHTML = `
    <button role="tab" id="price-overview-tab" aria-controls="price-overview" type="button">${dashboard ? 'Prices &amp; CO₂' : 'State prices'}</button>
    <button role="tab" id="ev-tab" aria-controls="ev-charging" type="button">EV Charging</button>`
  overview.before(tabs)
  const panel = document.createElement('section')
  panel.id = 'ev-charging'
  panel.setAttribute('role', 'tabpanel')
  panel.setAttribute('aria-labelledby', 'ev-tab')
  overview.after(panel)
  let initialized = false

  function selectView(showEV) {
    overview.hidden = showEV
    panel.hidden = !showEV
    for (const button of tabs.children) {
      const current = (button.id === 'ev-tab') === showEV
      button.tabIndex = current ? 0 : -1
      button.setAttribute('aria-selected', String(current))
    }
    if (showEV && !initialized) {
      initialized = true
      setupCalculator()
    }
  }

  function activate(button) {
    const showEV = button.id === 'ev-tab'
    selectView(showEV)
    const overviewHash = dashboard ? '#prices' : '#price-overview'
    history.replaceState(history.state, '', showEV ? '#ev-charging' : overviewHash)
    button.focus({ preventScroll: true })
  }

  tabs.addEventListener('click', event => {
    if (event.target.matches('button')) activate(event.target)
  })
  tabs.addEventListener('keydown', event => {
    const [first, last] = tabs.children
    const other = event.target === first ? last : first
    const target = { Home: first, End: last, ArrowRight: other, ArrowLeft: other }[event.key]
    if (target) {
      event.preventDefault()
      activate(target)
    }
  })
  function followLink() {
    const hash = location.hash
    const showEV = hash === '#ev-charging'
    const target = document.getElementById(hash.slice(1))
    if (showEV || !hash || hash === '#prices' || overview.contains(target)) {
      const restore = overview.hidden && !showEV
      selectView(showEV)
      if (showEV || target === overview) tabs.scrollIntoView()
      else if (restore && target) target.scrollIntoView()
    }
  }
  selectView(false)
  window.addEventListener('hashchange', followLink)
  followLink()

  function setupCalculator() {
    panel.innerHTML = `
      <div class="ev-form">
        <div class="ev-fields">
          <h3>Choose your EV</h3>
          <div class="ev-pair">
            <label>Make<select id="ev-make"><option value="">Manual entry</option></select></label>
            <label>Model<select id="ev-model" disabled><option value="">Choose model</option></select></label>
          </div>
          <div class="ev-pair">
            <label>Model year<select id="ev-year" disabled><option value="">Choose year</option></select></label>
            <label>Version<select id="ev-version" aria-describedby="ev-rating" disabled><option value="">Choose version</option></select></label>
          </div>
          <label>Electricity use (kWh/100 mi)
            <input id="ev-efficiency" value="30" type="number" step="any" min="0.01" max="500" inputmode="decimal" aria-describedby="ev-rating">
          </label>
          <p id="ev-rating">Example value. Use electricity drawn at the wall, including charging losses.</p>
          <p id="ev-catalog" role="status">Loading vehicle ratings…</p>
          <fieldset>
            <legend>Monthly driving</legend>
            <div class="ev-presets">
              <label><input type="radio" name="ev-driving" value="500">Low<small>500 mi</small></label>
              <label><input type="radio" name="ev-driving" value="1000" checked>Moderate<small>1,000 mi</small></label>
              <label><input type="radio" name="ev-driving" value="1500">High<small>1,500 mi</small></label>
              <label><input type="radio" name="ev-driving" value="custom">Custom</label>
            </div>
          </fieldset>
          <div class="ev-pair">
            <label>Miles per month<input id="ev-miles" type="number" value="1000" min="0" max="100000" step="any" inputmode="decimal"></label>
            <label>Charged at home (%)<input id="ev-home" type="number" value="100" min="0" max="100" step="any" inputmode="decimal"></label>
          </div>
          <label id="ev-public-field" hidden>Public rate (¢/kWh)
            <input id="ev-public" type="number" min="0" max="1000" step="any" inputmode="decimal" placeholder="Enter your public rate">
          </label>
        </div>
        <div class="ev-fields">
          <h3>Charging costs</h3>
          <div class="ev-pair">
            <label>State or DC<select id="ev-area" disabled><option value="">Loading…</option></select></label>
            <label>Compare with<select id="ev-peer" disabled><option value="">No comparison</option></select></label>
          </div>
          <label id="ev-custom-field"><span id="ev-home-label">Your home rate (¢/kWh, optional)</span>
            <input id="ev-custom" type="number" min="0" max="1000" step="any" inputmode="decimal" placeholder="Use state average">
          </label>
          <p id="ev-rate-note">Loading residential prices…</p>
          <div class="ev-estimate" role="status" aria-atomic="true">
            <p id="ev-error"></p>
            <div id="ev-output" hidden>
              <p id="ev-basis"></p>
              <div id="ev-amounts"></div>
              <p id="ev-split"></p>
              <p id="ev-comparison" hidden></p>
            </div>
          </div>
          <p>These estimates use 2025 average residential rates from the <a href="https://www.eia.gov/electricity/annual/html/epa_02_10.html">U.S. EIA</a>. Weather, driving conditions and time-of-use pricing can change your cost.</p>
          <p>The November 2026 snapshot of <a href="https://www.fueleconomy.gov/feg/download.shtml">FuelEconomy.gov</a> covers selected battery-electric cars and trucks. EPA combined ratings already include charging losses.</p>
        </div>
      </div>`

    const field = name => document.getElementById('ev-' + name)
    const make = field('make')
    const model = field('model')
    const year = field('year')
    const version = field('version')
    const efficiency = field('efficiency')
    const area = field('area')
    const peer = field('peer')
    const custom = field('custom')
    const miles = field('miles')
    const home = field('home')
    const away = field('public')
    const rates = new Map()
    const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
    const energy = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
    let manual = efficiency.value
    let vehicles = []

    function populate(select, label, values) {
      select.replaceChildren(new Option(label, ''))
      for (const value of new Set(values)) select.add(new Option(value, value))
      select.disabled = select.options.length === 1
      if (select.options.length === 2) select.selectedIndex = 1
    }

    function chooseVehicle(changed) {
      const models = vehicles.filter(row => row[0] === make.value)
      if (changed === make) populate(model, 'Choose model', models.map(row => row[1]))
      const years = models.filter(row => row[1] === model.value)
      if (changed === make || changed === model) {
        populate(year, 'Choose year', years.map(row => row[2]).reverse())
      }
      const variants = years.filter(row => row[2] === Number(year.value))
      if (changed !== version) populate(version, 'Choose version', variants.map(row => row[3]))
      const selected = variants.find(row => row[3] === version.value)
      efficiency.readOnly = Boolean(make.value)
      if (selected) {
        efficiency.value = selected[4]
        // The native select can clip the trim or tire size on small screens.
        field('rating').textContent = year.value + ' ' + make.value + ' ' + version.value +
          ' · EPA combined use, rounded to one decimal. Choose manual entry to use your own reading.'
      } else if (make.value) {
        efficiency.value = ''
        field('rating').textContent = 'Choose a model, year and version to get the EPA rating.'
      } else {
        efficiency.value = manual
        field('rating').textContent = 'Use electricity drawn at the wall, including charging losses.'
      }
    }

    function update() {
      const atHome = home.valueAsNumber / 100
      field('public-field').hidden = !(atHome < 1)
      field('custom-field').hidden = atHome === 0
      if (rates.size) {
        peer.disabled = atHome === 0
        field('rate-note').textContent = atHome === 0
          ? 'State rates only affect home charging. Your public rate applies to every mile.'
          : 'The comparison uses the same mileage, charging split and public rate.'
      }
      const primary = rates.get(area.value)
      const other = rates.get(peer.value)
      field('output').hidden = true
      const error = field('error')
      if (make.value && !version.value) {
        error.textContent = 'Finish choosing your EV to see costs.'
        return
      }
      custom.removeAttribute('aria-invalid')
      const required = [efficiency, miles, home]
      if (atHome < 1) required.push(away)
      if (atHome > 0 && (!primary || custom.value || custom.validity.badInput)) required.push(custom)
      for (const input of required) {
        const invalid = input.value === '' || !input.validity.valid
        input.setAttribute('aria-invalid', String(invalid))
        if (invalid) {
          error.textContent = input.labels[0].textContent.trim().split(' (')[0] +
            ' must be between ' + input.min + ' and ' + input.max + '.'
          return
        }
      }
      const homeRate = atHome === 0 ? 0 : custom.value ? custom.valueAsNumber : primary.price
      const kwh = miles.valueAsNumber * efficiency.valueAsNumber / 100
      const homeKwh = kwh * atHome
      const publicKwh = kwh - homeKwh
      const publicCost = publicKwh ? publicKwh * away.valueAsNumber / 100 : 0
      const cost = homeKwh * homeRate / 100 + publicCost
      error.textContent = ''
      field('basis').textContent = atHome === 0 ? 'Public charging only'
        : (custom.value ? 'Your home rate' : primary.name) + ' · ' + homeRate + '¢/kWh at home'
      const amounts = field('amounts')
      amounts.replaceChildren()
      for (const [period, multiplier] of [['Monthly', 1], ['Yearly', 12]]) {
        const group = document.createElement('div')
        const amount = document.createElement('strong')
        const use = document.createElement('small')
        amount.textContent = usd.format(cost * multiplier)
        use.textContent = energy.format(kwh * multiplier) + ' kWh'
        group.append(period, amount, use)
        amounts.append(group)
      }
      field('split').textContent = energy.format(homeKwh) + ' kWh at home and ' +
        energy.format(publicKwh) + ' kWh in public per month.'
      const compare = field('comparison')
      compare.hidden = !other || atHome === 0
      if (!compare.hidden) {
        const total = homeKwh * other.price / 100 + publicCost
        const difference = (total - cost) * 12
        const savings = Math.abs(difference) < 0.005 ? 'the same yearly cost'
          : usd.format(Math.abs(difference)) + (difference < 0 ? ' less' : ' more') + ' per year'
        compare.textContent = other.name + ' at ' + other.price + '¢/kWh at home · ' +
          usd.format(total) + '/month · ' + usd.format(total * 12) + '/year (' + savings + ')'
      }
      field('output').hidden = false
    }

    function syncArea() {
      if (area.value === peer.value) peer.value = ''
      for (const option of peer.options) option.disabled = option.value === area.value
      custom.placeholder = 'Use ' + rates.get(area.value).price + '¢/kWh'
    }

    panel.addEventListener('input', event => {
      const input = event.target
      if (input.tagName === 'SELECT') return
      if (input.name === 'ev-driving') {
        if (input.value === 'custom') miles.focus()
        else miles.value = input.value
      }
      if (input === miles) panel.querySelector('[value="custom"]').checked = true
      if (input === efficiency) {
        manual = efficiency.value
        field('rating').textContent = 'Use electricity drawn at the wall, including charging losses.'
      }
      update()
    })
    panel.addEventListener('change', event => {
      const input = event.target
      if (input === area) syncArea()
      if ([make, model, year, version].includes(input)) chooseVehicle(input)
      update()
    })

    async function loadVehicles() {
      try {
        const response = await fetch(new URL('vehicles.json', assets))
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!Array.isArray(data) || !data.length || !data.every(row =>
          Array.isArray(row) && row.length === 5 && row[0] && row[1] && Number.isInteger(row[2]) &&
          row[3] && Number.isFinite(row[4]) && row[4] > 0 && row[4] <= 500)) throw new Error()
        vehicles = data
        const makes = [...new Set(data.map(row => row[0]))].sort((a, b) => a.localeCompare(b))
        populate(make, 'Manual entry', makes)
        const years = data.map(row => row[2])
        field('catalog').textContent = makes.length + ' makes · ' + data.length.toLocaleString('en-US') +
          ' battery EV ratings · select models from ' + Math.min(...years) + '–' + Math.max(...years) +
          '. Choose manual entry if yours is missing.'
      } catch {
        field('catalog').textContent = 'Vehicle ratings unavailable. Enter your own kWh per 100 miles.'
      }
    }

    async function loadRates() {
      try {
        const response = await fetch(new URL('../electricity-prices-by-state/residential-electricity-prices-2025.csv', assets))
        if (!response.ok) throw new Error()
        const rows = (await response.text()).trim().split(/\r?\n/).slice(1)
        for (const row of rows) {
          const [code, name, rate] = row.split(',')
          const price = Number(rate)
          if (!/^[A-Z]{2}$/.test(code) || !name || !Number.isFinite(price) || price <= 0 || rates.has(code)) throw new Error()
          rates.set(code, { name: code === 'US' ? 'U.S. average' : name, price })
        }
        if (rates.size !== 52 || !rates.has('US')) throw new Error()
        area.replaceChildren()
        for (const code of ['US', ...Array.from(rates.keys()).filter(code => code !== 'US')]) {
          area.add(new Option(rates.get(code).name, code))
          peer.add(new Option(rates.get(code).name, code))
        }
        const requested = document.getElementById('area')?.value || new URLSearchParams(location.search).get('state')?.toUpperCase()
        area.value = rates.has(requested) ? requested : 'US'
        if (area.value !== 'US') peer.value = 'US'
        area.disabled = peer.disabled = false
        syncArea()
      } catch {
        rates.clear()
        area.replaceChildren(new Option('Manual rate', ''))
        field('home-label').textContent = 'Your home rate (¢/kWh)'
        custom.placeholder = 'Enter home rate'
        field('rate-note').textContent = 'State rates unavailable. Enter your home rate in cents per kWh.'
      }
      update()
    }

    // A later selection in the bill calculator should carry over too.
    document.getElementById('price-overview').addEventListener('change', event => {
      if (!event.target.matches('#area, #cost-area, #price-map input')) return
      const code = document.getElementById('area').value
      if (!rates.has(code)) return
      area.value = code
      syncArea()
      update()
    })
    loadVehicles()
    loadRates()
  }
})()
