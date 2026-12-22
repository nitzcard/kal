import { expect, newUser, t, test } from './fixtures'

test('create an account, sign out and sign back in', async ({ page }) => {
  const user = newUser()
  await page.goto('/')
  await page.getByRole('button', { name: t('register') }).click()
  // Same place and fields, its own look; Back returns to signing in.
  const title = page.getByRole('heading', { level: 1, name: t('registerTitle') })
  await expect(title).toBeVisible()
  await page.goBack()
  await expect(title).toBeHidden()
  await page.getByRole('button', { name: t('register') }).click()
  await page.getByRole('textbox', { name: t('username') }).fill(user.username)
  await page.getByRole('textbox', { name: t('password') }).fill(user.password)
  await page
    .getByRole('main')
    .getByRole('button', { name: t('register') })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: t('navDiary') })).toBeVisible()

  await page.getByRole('link', { name: t('navSettings') }).click()
  await page.getByRole('button', { name: t('signOut') }).click()
  await expect(page.getByRole('heading', { level: 1, name: t('signInTitle') })).toBeVisible()

  await page.getByRole('textbox', { name: t('username') }).fill(user.username)
  await page.getByRole('textbox', { name: t('password') }).fill('wrong-password')
  await page
    .getByRole('main')
    .getByRole('button', { name: t('signIn') })
    .click()
  await expect(page.getByText(t('signInInvalid'))).toBeVisible()

  await page.getByRole('textbox', { name: t('password') }).fill(user.password)
  await page
    .getByRole('main')
    .getByRole('button', { name: t('signIn') })
    .click()
  // Back on the page it signed out from.
  await expect(page.getByRole('button', { name: t('signOut') })).toBeVisible()
})

test('an email works as the username, and a bad one says what is wrong', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: t('register') }).click()
  const name = page.getByRole('textbox', { name: t('username') })
  const create = page.getByRole('main').getByRole('button', { name: t('register') })
  await name.fill('dana@mail')
  await page.getByRole('textbox', { name: t('password') }).fill('e2e-password')
  await create.click()
  await expect(page.getByRole('alert')).toHaveText(t('registerBadEmail'))
  await name.fill(`${newUser().username}@mail.example.com`)
  await create.click()
  await expect(page.getByRole('heading', { level: 1, name: t('navDiary') })).toBeVisible()
})

test('a signed-out visitor sees the sign-in form, and the nav offers only Research and Sign in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: t('signInTitle') })).toBeVisible()
  const links = page.getByRole('navigation').getByRole('link')
  await expect(links).toHaveText([t('navResearch'), t('signIn')])
  await links.first().click()
  await expect(page).toHaveTitle(new RegExp(`^${t('navResearch')}`))
  await expect(links).toHaveText([t('navResearch'), t('signIn')])
  await expect(links.first()).toHaveAttribute('aria-current', 'page')
  await links.last().click()
  await expect(page.getByRole('heading', { level: 1, name: t('signInTitle') })).toBeVisible()
})

test('a new visitor gets Hebrew and can switch language before signing in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: t('signInTitle') })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Kal' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Kal' })).toBeVisible()
  await page.getByRole('button', { name: 'עברית' }).click()
  await expect(page.getByRole('heading', { level: 1, name: t('signInTitle') })).toBeVisible()
})
