import { expect, it } from 'vite-plus/test'
import { sqlParts } from './d1.ts'

it('sends lines together while they fit, and never splits one', () => {
  expect(sqlParts('SELECT 1;\nSELECT 2;\n\nSELECT 3;\n', 20)).toEqual(['SELECT 1;\nSELECT 2;', 'SELECT 3;'])
  expect(sqlParts("SELECT 'אבגדה';\nSELECT 1;\n", 25)).toEqual(["SELECT 'אבגדה';", 'SELECT 1;'])
  expect(sqlParts('\n')).toEqual([])
})
