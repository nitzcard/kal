// Parts of the diary that open in a sheet and pull in a lot of code (search sources, the AI clients). They are left out
// of the first download: the sheet loads them on first open, and App fetches them once the app is idle.

export const loadChat = () => import('../components/Chat')
export const loadAddFood = () => import('../pages/AddFood')
export const loadRecalc = () => import('../pages/diary/RecalcSheet')
