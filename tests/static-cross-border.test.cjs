const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const source = readFileSync(join(__dirname, '../classes/UI/UsLatestSection.php'), 'utf8')

test('unavailable cross-border country reports explain the lag and link the annual report', () => {
  assert.match(source, /No Canada\/Mexico report is available for the latest matched hour\./)
  assert.match(source, /direct interchange reports later than the national balance/)
  assert.match(source, /missing reports are left blank rather than treated as zero/)
  assert.match(source, /href="\/us-cross-border-electricity-flow\/"[^>]*>Read the annual cross-border report/)
})
