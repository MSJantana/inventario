export const DEFAULT_VALIDITY_YEARS = 5;
export const DEFAULT_BLOQUEAR_EDITAR_EXCLUIR_DOADO = true;
export const DEFAULT_CHROMEBOOK_IMPORT_ENABLED = true;
export const DEFAULT_EDITAR_ENABLED = true;
export const APP_VERSION = (import.meta.env.VITE_APP_VERSION as string) || '1.3.7';
export const APP_BUILD_VERSION = (import.meta.env.VITE_APP_BUILD_VERSION as string) || '1.3.7.1';

export const IS_DEV_ENVIRONMENT = (() => {
  if (import.meta.env.DEV) return true;
  if (typeof window !== 'undefined' && window.location) {
    const host = window.location.hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host.includes('10.12.3.231');
  }
  return false;
})();

export function getValidityYears(): number {
  const val = localStorage.getItem('equipmentValidityYears');
  if (!val) return DEFAULT_VALIDITY_YEARS;
  const parsed = Number.parseInt(val, 10);
  return Number.isNaN(parsed) ? DEFAULT_VALIDITY_YEARS : parsed;
}

export function setValidityYears(years: number) {
  localStorage.setItem('equipmentValidityYears', years.toString());
}

export function getBloquearEditarExcluirDoado(): boolean {
  const val = localStorage.getItem('bloquearEditarExcluirDoado');
  if (val === null) return DEFAULT_BLOQUEAR_EDITAR_EXCLUIR_DOADO;
  return val === 'true';
}

export function setBloquearEditarExcluirDoado(enabled: boolean) {
  localStorage.setItem('bloquearEditarExcluirDoado', String(enabled));
}

export function getChromebookImportEnabled(): boolean {
  const val = localStorage.getItem('chromebookImportEnabled');
  if (val === null) return DEFAULT_CHROMEBOOK_IMPORT_ENABLED;
  return val === 'true';
}

export function setChromebookImportEnabled(enabled: boolean) {
  localStorage.setItem('chromebookImportEnabled', String(enabled));
}

export function getEditarEnabled(): boolean {
  const val = localStorage.getItem('editarEnabled');
  if (val === null) return DEFAULT_EDITAR_ENABLED;
  return val === 'true';
}

export function setEditarEnabled(enabled: boolean) {
  localStorage.setItem('editarEnabled', String(enabled));
}
