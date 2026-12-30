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
      fuels.set(fuel, { ratio, share, gwh })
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

  // Build the second view from exactly the same 2025 figures as the lookup.
  const national = readArea(document.getElementById('US'))
  national.title = 'U.S. average'
  const areas = new Map([national, ...states].map(item => [item.node.id, item]))
  const colors = new Map([
    ['Natural gas', 'gas'], ['Nuclear', 'nuclear'], ['Coal', 'coal'], ['Wind', 'wind'],
    ['Solar', 'solar'], ['Hydro', 'hydro'], ['Biomass', 'biomass'], ['Geothermal', 'geothermal'],
    ['Petroleum', 'oil'], ['Other fossil gas', 'fossil-gas'], ['Other energy', 'other-energy'],
    ['Pumped storage', 'pumped']
  ])
  const tabs = document.getElementById('mix-tabs')
  const lookup = document.getElementById('comparison')
  const panel = document.getElementById('state-comparison')
  const add = document.getElementById('add-state')
  const benchmark = document.getElementById('benchmark')
  const addButton = document.getElementById('add-area')
  const setButton = document.getElementById('set-reference')
  const output = document.getElementById('show-gwh')
  const scroll = document.getElementById('share-scroll')
  const hintScroll = document.getElementById('scroll-hint')
  const chart = document.getElementById('mix-bars')
  const table = document.getElementById('share-table')
  const status = document.getElementById('comparison-status')
  const savedBox = document.getElementById('saved-comparisons')
  const [lookupTab, compareTab] = tabs.querySelectorAll('button')
  const element = (tag, text, className = '') => {
    const node = document.createElement(tag)
    node.textContent = text
    node.className = className
    return node
  }
  const swatch = fuel => element('i', '', colors.get(fuel))
  // One label for the entire comparison, outside the clipped colored segments.
  const tip = element('span', '', 'mix-tip')
  tip.setAttribute('aria-hidden', 'true')
  let activePart = null
  function clearFuel() {
    if (!activePart) return
    activePart.parentNode.removeAttribute('aria-activedescendant')
    activePart.setAttribute('aria-selected', 'false')
    activePart.classList.remove('is-tapped')
    activePart = null
    tip.remove()
  }
  function showFuel(part, touch = false) {
    clearFuel()
    if (!part) return
    activePart = part
    const bar = part.parentNode
    bar.setAttribute('aria-activedescendant', part.id)
    part.setAttribute('aria-selected', 'true')
    part.classList.toggle('is-tapped', touch)
    tip.replaceChildren(swatch(part.dataset.fuel), part.getAttribute('aria-label'))
    bar.after(tip)
    const segment = part.getBoundingClientRect()
    const bounds = bar.getBoundingClientRect()
    const center = segment.left - bounds.left + segment.width / 2
    const left = Math.max(0, Math.min(center - tip.offsetWidth / 2, bounds.width - tip.offsetWidth))
    tip.style.left = left + 'px'
    tip.style.setProperty('--pointer', (center - left) + 'px')
  }
  const segmentAt = target => target.closest('#mix-bars .mix-bar > span')
  chart.addEventListener('pointerover', event => {
    if (event.pointerType !== 'touch') {
      const part = segmentAt(event.target)
      if (part !== activePart) showFuel(part)
    }
  })
  chart.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch') clearFuel()
  })
  document.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch') showFuel(segmentAt(event.target), true)
  })
  chart.addEventListener('focusin', event => {
    if (event.target.matches('.mix-bar:focus-visible')) showFuel(event.target.firstElementChild)
  })
  chart.addEventListener('focusout', event => {
    if (event.target === activePart?.parentNode) clearFuel()
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') clearFuel()
    const bar = event.target
    if (!bar.matches?.('#mix-bars .mix-bar')) return
    const current = activePart?.parentNode === bar ? activePart : null
    const next = {
      ArrowRight: current?.nextElementSibling || bar.firstElementChild,
      ArrowLeft: current?.previousElementSibling || bar.lastElementChild,
      Home: bar.firstElementChild,
      End: bar.lastElementChild
    }[event.key]
    if (!next) return
    event.preventDefault()
    showFuel(next)
  })
  window.addEventListener('resize', clearFuel)
  window.addEventListener('blur', clearFuel)
  const display = code => code === 'US' ? 'U.S.' : code
  let codes = ['US', 'TX', 'CA']
  let started = false

  // Share only the selected areas, in order. Never copy URL parameters,
  // unrecognised fragments or other comparisons stored on this device.
  const copy = document.getElementById('copy-comparison')
  const label = copy.querySelector('span')
  const manual = document.getElementById('manual-comparison')
  const field = manual.querySelector('input')
  const comparisonHash = () => '#state-comparison=' + codes.join(',')
  let attempt = 0
  let timer
  function clearCopy() {
    attempt++
    clearTimeout(timer)
    label.textContent = 'Copy link'
    manual.hidden = true
    field.value = ''
  }
  copy.addEventListener('click', async () => {
    clearCopy()
    const current = attempt
    const link = document.querySelector('link[rel="canonical"]').href + comparisonHash()
    try {
      await navigator.clipboard.writeText(link)
      if (current !== attempt) return
      label.textContent = 'Link copied'
      status.textContent = 'Comparison link copied.'
      timer = setTimeout(clearCopy, 3000)
    } catch {
      if (current !== attempt) return
      manual.hidden = false
      field.value = link
      field.focus()
      field.select()
      status.textContent = 'Automatic copying is unavailable. Copy the selected link.'
    }
  })

  function checkWidth() {
    hintScroll.hidden = scroll.scrollWidth <= scroll.clientWidth
  }
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(checkWidth)
    observer.observe(scroll)
    observer.observe(table)
  } else window.addEventListener('resize', checkWidth)

  // Browsing a native select with arrow keys fires change on every step.
  // Only the adjacent button commits a new area or reference.
  function checkSelection() {
    addButton.disabled = !areas.has(add.value) || codes.includes(add.value)
    setButton.disabled = !areas.has(benchmark.value) || benchmark.value === codes[0]
  }

  function draw() {
    clearCopy()
    clearFuel()
    const areasShown = codes.map(code => areas.get(code))
    // Negative net output is not a slice. Keep one common scale, even when
    // generation from the positive sources is slightly above the net total.
    const scale = Math.max(1, ...areasShown.map(item =>
      [...item.fuels.values()].reduce((sum, v) => sum + Math.max(0, v.ratio ?? 0), 0)))
    benchmark.value = codes[0]
    add.value = ''
    for (const option of add.options) option.disabled = codes.includes(option.value)
    add.disabled = codes.length === areas.size
    checkSelection()
    chart.replaceChildren()
    const header = table.tHead
    const body = table.tBodies[0]
    header.replaceChildren()
    body.replaceChildren()
    const row = header.insertRow()
    row.append(element('th', 'Source'))
    for (const [i, item] of areasShown.entries()) {
      const code = codes[i]
      const column = element('th', display(code))
      column.scope = 'col'
      column.setAttribute('aria-label', item.title)
      row.append(column)
      const group = element('div', '', 'mix-row')
      const label = element('div', '', 'mix-label')
      const profile = item.node.querySelector('a')
      const title = element(profile ? 'a' : 'strong', item.title)
      if (profile) title.href = profile.href
      label.append(title, element('span', item.total.toLocaleString('en-US') + ' GWh'))
      if (i) {
        const remove = element('button', '×')
        remove.type = 'button'
        remove.setAttribute('aria-label', 'Remove ' + item.title)
        remove.addEventListener('click', () => {
          codes.splice(i, 1)
          update(item.title + ' removed.')
          const buttons = chart.querySelectorAll('button')
          ;(buttons[i - 1] || buttons[i - 2] || add).focus()
        })
        label.append(remove)
      }
      const bar = element('div', '', 'mix-bar')
      bar.setAttribute('role', 'listbox')
      bar.setAttribute('aria-orientation', 'horizontal')
      bar.setAttribute('aria-label', item.title + ' generation sources')
      bar.setAttribute('aria-describedby', 'mix-instructions')
      for (const [fuel, color] of colors) {
        const result = item.fuels.get(fuel)
        if (!result || !(result.ratio > 0)) continue
        const part = element('span', '', color)
        part.style.width = result.ratio / scale * 100 + '%'
        part.id = 'mix-' + code + '-' + color
        part.dataset.fuel = fuel
        part.setAttribute('role', 'option')
        part.setAttribute('aria-selected', 'false')
        part.setAttribute('aria-label', fuel + ' · ' + result.share)
        part.append(element('b', result.share))
        bar.append(part)
      }
      const track = element('div', '', 'mix-track')
      if (bar.childElementCount) bar.tabIndex = 0
      else bar.setAttribute('aria-hidden', 'true')
      track.append(bar)
      group.append(label, track)
      for (const [fuel, entry] of item.fuels) {
        if (entry.ratio === null) group.append(element('small', fuel + ' unavailable'))
      }
      chart.append(group)
    }
    const key = document.getElementById('mix-key')
    key.replaceChildren()
    for (const [fuel] of colors) {
      const values = areasShown.map(a => a.fuels.get(fuel))
      if (!values.some(v => v && v.ratio !== 0)) continue
      if (values.some(v => v?.ratio >= .03)) {
        const entry = element('span', fuel)
        entry.prepend(swatch(fuel))
        key.append(entry)
      }
      const line = body.insertRow()
      const th = element('th', fuel)
      th.scope = 'row'
      th.prepend(swatch(fuel))
      line.append(th)
      // Only sources zero in both years are omitted from the static tables.
      for (const v of values) {
        const cell = line.insertCell()
        cell.textContent = v?.share ?? '0.0%'
        if (output.checked && v?.ratio !== null) {
          cell.append(element('small', (v?.gwh ?? '0') + ' GWh'))
        }
      }
    }
    document.getElementById('one-area').hidden = codes.length > 1
    checkWidth()
    showSavedSelection()
  }

  // Only open the browser's collection on request. A shared URL always sets
  // the active areas independently of anything saved on this device.
  function setupSavedComparisons(box) {
    if (!box) return () => {}
    const key = 'uspowerdata:state-mix:v1'
    const saveButton = document.getElementById('save-mix')
    const clearButton = document.getElementById('clear-saved')
    const current = document.getElementById('save-codes')
    const savedList = document.getElementById('saved-list')
    const notice = document.getElementById('saved-status')
    const blocked = 'Browser storage is unavailable. Bookmark this page to keep the comparison.'
    let entries = []

    function valid(entry) {
      if (typeof entry !== 'string') return false
      const ids = entry.split(',')
      return ids.length <= areas.size && new Set(ids).size === ids.length && ids.every(id => areas.has(id))
    }

    function selection() {
      if (!box.open) return
      current.textContent = codes.map(display).join(' · ')
      const saved = entries.includes(codes.join(','))
      saveButton.textContent = saved ? 'Already saved' : 'Save comparison'
      saveButton.setAttribute('aria-disabled', String(saved || saveButton.disabled))
      if (!saveButton.disabled) notice.textContent = ''
    }

    function render(message) {
      savedList.replaceChildren()
      clearButton.hidden = !entries.length
      for (const entry of entries) {
        const ids = entry.split(',')
        const names = ids.map(id => areas.get(id).title).join(', ')
        const open = element('button', 'Open ')
        const short = element('span', ids.map(display).join(', '))
        if (ids.length <= 4) {
          open.append(element('span', names, 'saved-names'))
          short.className = 'saved-codes'
        }
        open.append(short)
        open.title = names
        const remove = element('button', 'Remove')
        open.type = remove.type = 'button'
        remove.setAttribute('aria-label', 'Remove saved comparison ' + names)
        open.addEventListener('click', () => {
          codes = ids.slice()
          box.open = false
          update('Opened ' + names + '.')
          const summary = box.querySelector('summary')
          summary.focus({ preventScroll: true })
          summary.scrollIntoView({ block: 'start' })
        })
        remove.addEventListener('click', () => {
          const index = entries.indexOf(entry)
          if (!read()) return
          if (entries.includes(entry)) {
            if (!write(entries.filter(item => item !== entry), 'Saved comparison removed.')) return
          } else render('This comparison was already removed.')
          const buttons = savedList.querySelectorAll('button:last-child')
          ;(buttons[index] || buttons[index - 1] || saveButton).focus()
        })
        const row = element('li', '')
        row.append(open, remove)
        savedList.append(row)
      }
      selection()
      notice.textContent = message
    }

    // Never repair or overwrite unrecognised data silently. Clear only our key.
    function read() {
      let raw
      try {
        raw = localStorage.getItem(key)
      } catch {
        entries = []
        saveButton.disabled = true
        render(blocked)
        return false
      }
      saveButton.disabled = false
      try {
        const values = raw === null ? [] : JSON.parse(raw)
        if (!Array.isArray(values) || !values.every(valid)) throw new Error()
        entries = [...new Set(values)]
        return true
      } catch {
        entries = []
        saveButton.disabled = true
        render('Saved comparisons could not be read. Clear them to start again or bookmark this page.')
        clearButton.hidden = false
        return false
      }
    }

    function write(values, message) {
      const next = values.length ? JSON.stringify(values) : null
      try {
        if (next === null) localStorage.removeItem(key)
        else localStorage.setItem(key, next)
        if (localStorage.getItem(key) !== next) throw new Error()
      } catch {
        notice.textContent = 'Could not confirm the change. Check browser storage or bookmark this page.'
        return false
      }
      entries = values
      saveButton.disabled = false
      render(message)
      return true
    }

    function refresh() {
      if (box.open && !panel.hidden && read()) render('')
    }
    box.addEventListener('toggle', refresh)
    window.addEventListener('storage', event => {
      if (event.key === key || event.key === null) refresh()
    })
    saveButton.addEventListener('click', () => {
      if (saveButton.getAttribute('aria-disabled') === 'true' || !read()) return
      const entry = codes.join(',')
      if (entries.includes(entry)) render('This comparison is already saved.')
      else write([entry, ...entries], 'Comparison saved in this browser.')
    })
    clearButton.addEventListener('click', () => {
      if (window.confirm('Clear all saved State mix comparisons from this browser?') &&
          write([], 'Saved comparisons cleared.')) saveButton.focus()
    })
    box.hidden = false
    return selection
  }

  function setView(comparing) {
    clearFuel()
    if (!comparing) clearCopy()
    lookup.hidden = comparing
    panel.hidden = !comparing
    if (!comparing && savedBox) savedBox.open = false
    for (const tab of [lookupTab, compareTab]) {
      const active = tab === (comparing ? compareTab : lookupTab)
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
    }
    if (comparing) draw()
  }

  // Keep a bookmarkable selection locally in the fragment. Only known codes
  // are read or written. The first code is always the reference area.
  function syncLink(comparing) {
    const hash = comparing ? comparisonHash() : '#comparison'
    history.replaceState(history.state, '', hash)
  }

  function update(message) {
    draw()
    syncLink(true)
    status.textContent = message + ' ' + codes.length + (codes.length === 1 ? ' area' : ' areas') + ' in the comparison.'
  }

  function fromLink() {
    const [view, values] = location.hash.split('=')
    const comparing = view === '#state-comparison'
    if (comparing && values) {
      const known = values.toUpperCase().split(',').filter(code => areas.has(code))
      if (known.length) codes = [...new Set(known)]
    }
    if (comparing || !view || view === '#comparison') setView(comparing)
    if (comparing) started = true
  }

  for (const [code, item] of areas) {
    const name = code === 'US' ? item.title : item.title + ' (' + code + ')'
    add.add(new Option(name, code))
    benchmark.add(new Option(name, code))
    if (item === national) continue
    const choose = element('button', 'Compare ' + item.title, 'compare-area')
    choose.type = 'button'
    choose.addEventListener('click', () => {
      if (!started) codes = ['US']
      if (!codes.includes(code)) codes.push(code)
      compareTab.click()
      compareTab.focus({ preventScroll: true })
      tabs.scrollIntoView({ block: 'start' })
    })
    item.node.append(choose)
  }
  add.addEventListener('change', checkSelection)
  benchmark.addEventListener('change', checkSelection)
  output.addEventListener('change', draw)
  addButton.addEventListener('click', () => {
    const code = add.value
    if (!areas.has(code) || codes.includes(code)) return
    codes.push(code)
    update(areas.get(code).title + ' added.')
    if (add.disabled) benchmark.focus()
    else add.focus()
  })
  setButton.addEventListener('click', () => {
    const next = benchmark.value
    if (!areas.has(next) || next === codes[0]) return
    const rest = codes.slice(1).filter(code => code !== next)
    codes = [next, ...(rest.length ? rest : [codes[0]])]
    update('Comparing with ' + areas.get(next).title + '.')
    benchmark.focus()
  })
  for (const tab of [lookupTab, compareTab]) {
    tab.addEventListener('click', () => {
      const comparing = tab === compareTab
      if (comparing) started = true
      setView(comparing)
      syncLink(comparing)
    })
    tab.addEventListener('keydown', event => {
      let next
      if (event.key === 'Home') next = lookupTab
      if (event.key === 'End') next = compareTab
      if (['ArrowLeft', 'ArrowRight'].includes(event.key)) next = tab === lookupTab ? compareTab : lookupTab
      if (!next) return
      event.preventDefault()
      next.focus()
      next.click()
    })
  }
  lookup.setAttribute('role', 'tabpanel')
  lookup.setAttribute('aria-labelledby', 'lookup-tab')
  const showSavedSelection = setupSavedComparisons(savedBox)
  tabs.hidden = false
  window.addEventListener('hashchange', fromLink)
  fromLink()
})()
