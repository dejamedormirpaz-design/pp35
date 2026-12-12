// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../../app/App';

afterEach(() => {
  cleanup();
});

describe('UI E2E — Compatibilidad, Lab Experimental, Referencia Permanente, Automatización, Mixdown Tiempo Real y MIDI', () => {
  it('muestra separación de arquitectura en el Workspace Strip (CATE 144 4×4 vs CATSAM 246 6×4)', () => {
    render(<App />);

    expect(screen.getByTestId('workspace-arch-summary').textContent).toContain('4 CH MIX · 4 PISTAS REC');
    fireEvent.change(screen.getByTestId('machine-switcher-select'), {
      target: { value: 'tascam-246' },
    });
    expect(screen.getByTestId('workspace-arch-summary').textContent).toContain('6 CH MIX · 4 PISTAS REC');
  });

  it('permite montar y duplicar la Referencia Permanente (~20s) y probar Compatibilidad Caso C / Lab Experimental en el modal', async () => {
    render(<App />);

    // Montar referencia permanente desde Workspace Strip
    fireEvent.click(screen.getByTestId('workspace-recall-ref-btn'));
    expect(screen.getByTestId('workspace-permanent-ref-tag')).toBeTruthy();
    expect(screen.getByTestId('bay-permanent-ref-badge')).toBeTruthy();

    // Abrir Compatibilidad y Lab
    fireEvent.click(screen.getByTestId('workspace-open-compat-lab-btn'));
    const panel = await waitFor(() => screen.getByTestId('compatibility-lab-panel'), { timeout: 5000 });
    expect(within(panel).getByTestId('permanent-ref-active-badge')).toBeTruthy();
    const srcSelect = within(panel).getByTestId('ref-source-machine-select') as HTMLSelectElement;
    expect(srcSelect.value).toBe('tascam-246');
    const metaCard = within(panel).getByTestId('permanent-ref-metadata-card');
    expect(metaCard.textContent).toContain('case-ref-1982-catsam246-4track');
    expect(metaCard.textContent).toContain('Pista 1');
    expect(metaCard.textContent).toContain('Pista 4');

    // Probar diagnóstico Caso C sobre cartucho MK20 sin destruir cinta actual
    fireEvent.click(within(panel).getByTestId('probe-mk20-case-c-btn'));
    expect(within(panel).getByTestId('probe-analysis-result').textContent).toContain('Caso C');

    // Activar Laboratorio Experimental opt-in
    const labBtn = within(panel).getByTestId('toggle-experimental-lab-btn');
    fireEvent.click(labBtn);
    expect(labBtn.getAttribute('aria-pressed')).toBe('true');

    // Duplicar referencia permanente como copia editable
    fireEvent.click(within(panel).getByTestId('duplicate-permanent-ref-btn'));
    expect(screen.queryByTestId('workspace-permanent-ref-tag')).toBeNull();
  }, 30000);

  it('permite controlar C.A.S.E. Automation System, abrir editor de curvas, Mixdown en tiempo real y sección MIDI', async () => {
    render(<App />);

    // Toggle global y modo desde Workspace Strip
    const autoBtn = screen.getByTestId('workspace-auto-toggle-btn');
    expect(autoBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(autoBtn);
    expect(autoBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('workspace-auto-mode-write'));
    fireEvent.click(screen.getByTestId('workspace-open-auto-btn'));

    const autoDialog = await waitFor(() => screen.getByTestId('case-automation-dialog'), { timeout: 5000 });
    fireEvent.click(within(autoDialog).getByTestId('auto-capture-point-btn'));
    expect(screen.getByTestId('workspace-open-auto-btn').textContent).toContain('(1)');
    fireEvent.click(within(autoDialog).getByRole('button', { name: 'Cerrar' }));

    // Abrir MixdownDialog y verificar modo Tiempo Real
    fireEvent.click(screen.getByRole('button', { name: 'Exportar Mixdown' }));
    const rtTab = await waitFor(() => screen.getByTestId('mixdown-mode-realtime-btn'), { timeout: 5000 });
    fireEvent.click(rtTab);
    expect(screen.getByTestId('realtime-mixdown-timer').textContent).toContain('0.00 s');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    // Abrir Diagnóstico y verificar sección Controladores MIDI Físicos
    fireEvent.click(screen.getAllByRole('button', { name: 'Diagnóstico' })[0]);
    const midiSec = await waitFor(() => screen.getByTestId('midi-controller-section'), { timeout: 5000 });
    expect(midiSec.textContent).toContain('Portastudio Console Classic CC + MMC');
  }, 30000);
});
