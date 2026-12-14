import { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { APP_BUILD_VERSION } from '../services/settings';
import {
  APP_VERSION_UNSUPPORTED_EVENT,
  consumePendingAppVersionUnsupported,
  fetchAppVersionInfo,
  shouldBlockVersion,
  type AppVersionBlockDetail,
} from '../services/appVersion';

export default function VersionBlockScreen() {
  const [block, setBlock] = useState<AppVersionBlockDetail | null>(null);

  useEffect(() => {
    let active = true;

    const pending = consumePendingAppVersionUnsupported();
    if (pending) setBlock(pending);

    const check = async () => {
      const info = await fetchAppVersionInfo();
      if (!active || !info || !shouldBlockVersion(info, APP_BUILD_VERSION)) return;
      setBlock({
        current: APP_BUILD_VERSION,
        minSupported: info.minSupported,
        latest: info.latest,
      });
    };

    void check();

    const onUnsupported = (event: Event) => {
      const detail = (event as CustomEvent<AppVersionBlockDetail>).detail;
      if (!detail) return;
      setBlock({
        current: detail.current || APP_BUILD_VERSION,
        minSupported: detail.minSupported,
        latest: detail.latest,
      });
    };

    window.addEventListener(APP_VERSION_UNSUPPORTED_EVENT, onUnsupported);
    return () => {
      active = false;
      window.removeEventListener(APP_VERSION_UNSUPPORTED_EVENT, onUnsupported);
    };
  }, []);

  if (!block) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="version-block-title"
      aria-describedby="version-block-description"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <ShieldAlert className="h-6 w-6" aria-hidden />
          </span>
          <h1 id="version-block-title" className="text-xl font-semibold text-slate-900">
            Atualização necessária
          </h1>
        </div>

        <p id="version-block-description" className="mb-6 text-sm leading-relaxed text-slate-600">
          Esta versão do sistema não é mais compatível com o servidor. Recarregue a página para
          carregar a versão mais recente. Se o aviso continuar aparecendo, limpe o cache do
          navegador (Ctrl + F5) ou procure o suporte de TI.
        </p>

        <dl className="mb-6 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Versão atual</dt>
            <dd className="font-medium text-slate-900">{block.current}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Versão mínima</dt>
            <dd className="font-medium text-slate-900">{block.minSupported}</dd>
          </div>
          {block.latest && block.latest !== block.minSupported && (
            <div className="col-span-2">
              <dt className="text-xs uppercase tracking-wide text-slate-500">Versão disponível</dt>
              <dd className="font-medium text-slate-900">{block.latest}</dd>
            </div>
          )}
        </dl>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
          Recarregar agora
        </button>
      </div>
    </div>
  );
}
