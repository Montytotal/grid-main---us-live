// The complete table stays readable if scripting is disabled.
(() => {
  const body = document.querySelector('#rates tbody')
  const filter = document.getElementById('state')
  const order = document.getElementById('order')
  const rows = Array.from(body.rows, row => {
    const [name, price, previous] = Array.from(row.cells, cell => cell.textContent)
    return { row, name, code: row.dataset.code, price: Number(price), growth: price / previous }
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
})()
