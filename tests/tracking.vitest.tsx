// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { I18nextProvider } from 'react-i18next'
import { EstimateText, Status } from '../src/components/ui'
import i18n from '../src/lib/i18n'

describe('queue state display', () => {
  it('shows missing history and switching to Sinhala updates the text', async () => {
    const view = render(<I18nextProvider i18n={i18n}><EstimateText estimate={{ reason: 'history' }} /></I18nextProvider>)
    expect(screen.getByText('Estimate unavailable.')).toBeVisible()
    await i18n.changeLanguage('si')
    expect(await screen.findByText('ඇස්තමේන්තුව තවම ලබා දිය නොහැක.')).toBeVisible()
    await i18n.changeLanguage('en')
    view.unmount()
  })
  it('uses an explicit waiting status and never infers a call from the estimate', () => {
    render(<I18nextProvider i18n={i18n}><Status value="waiting" /><EstimateText estimate={{ reason:'available', seconds:0, target:'2026-12-08T10:00:00Z' }} /></I18nextProvider>)
    expect(screen.getByText('Waiting')).toBeVisible()
    expect(screen.getByText('0 min')).toBeVisible()
    expect(screen.queryByText('Called')).toBeNull()
  })
})

