import React from "react";
import { detectPlatform, isRunningStandalone } from "../../../utils/pwa/platform";
import {
  getInstallPromptState,
  promptInstall,
  subscribeInstallPrompt,
} from "../../../utils/pwa/installPrompt";
import { ehHostAdmin, enderecoDoAppAdmin } from "../../../utils/pwa/adminApp";
import { AddSquareIcon, DotsVerticalIcon, ShareIcon } from "../../Instalar/Icons";

/**
 * Cartão "Instalar o app do admin", no topo do painel (pedido de 18/12/2026).
 *
 * O app do admin é separado do app dos peregrinos: ícone verde com "ADMIN",
 * abre direto em /admin e continua pedindo o login de admin. Ver
 * utils/pwa/adminApp.
 *
 * - O app do admin mora em admin.caminhodoperdao.com.br (ver utils/pwa/adminApp).
 *   No site principal o cartão leva para lá; no endereço do admin, ensina a
 *   instalar. Aberto pelo próprio app do admin: não aparece. Escondido: vira
 *   uma linha que reabre.
 * - Android/computador com o convite do Chrome: um botão instala na hora.
 * - Sem convite: os passos pelo menu do Chrome.
 * - iPhone: os passos pelo Compartilhar do Safari (a Apple não deixa botão).
 */

const DISPENSADO_KEY = "cpd_admin_app_dispensado";

const VERDE = "#14532d";

const s: Record<string, React.CSSProperties> = {
  card: {
    border: "1px solid #bbe5c8",
    background: "#f0faf3",
    borderRadius: 14,
    padding: "14px 16px",
    margin: "0 0 1.5rem",
    display: "flex",
    gap: 14,
    alignItems: "flex-start",
  },
  icone: { width: 52, height: 52, borderRadius: 12, flex: "0 0 auto" },
  corpo: { minWidth: 0, flex: 1 },
  titulo: { margin: 0, fontSize: "1rem", fontWeight: 800, color: VERDE },
  texto: { margin: "4px 0 0", fontSize: "0.88rem", color: "#374151", lineHeight: 1.5 },
  passos: { margin: "8px 0 0", paddingLeft: 18, fontSize: "0.88rem", color: "#374151", lineHeight: 1.7 },
  passoIcone: { verticalAlign: "middle", margin: "0 2px", color: VERDE },
  acoes: { display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10, alignItems: "center" },
  botao: {
    border: "none",
    borderRadius: 10,
    background: VERDE,
    color: "#fff",
    fontWeight: 700,
    fontSize: "0.92rem",
    padding: "10px 16px",
    cursor: "pointer",
  },
  dispensar: {
    border: "none",
    background: "transparent",
    color: "#6b7280",
    fontSize: "0.85rem",
    textDecoration: "underline",
    cursor: "pointer",
    padding: "6px 4px",
  },
};

function lerDispensado(): boolean {
  try {
    return window.localStorage.getItem(DISPENSADO_KEY) === "1";
  } catch {
    return false;
  }
}

const Icone: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={s.passoIcone}>{children}</span>
);

const InstalarAppAdmin: React.FC = () => {
  const [plataforma] = React.useState(() => detectPlatform(navigator));
  const [noApp] = React.useState(() => isRunningStandalone(window));
  const [dispensado, setDispensado] = React.useState(lerDispensado);
  const [recusou, setRecusou] = React.useState(false);
  const convite = React.useSyncExternalStore(
    subscribeInstallPrompt,
    getInstallPromptState,
    getInstallPromptState,
  );

  const noEnderecoDoAdmin = ehHostAdmin(window.location.hostname);

  // Dentro do próprio app do admin, nada a oferecer.
  if (noApp && noEnderecoDoAdmin) return null;

  // Dispensado vira uma linha só, para dar para voltar aos passos.
  if (dispensado) {
    return (
      <p style={{ margin: "0 0 1.25rem" }}>
        <button
          type="button"
          style={{ ...s.dispensar, padding: 0, color: VERDE }}
          onClick={() => {
            try {
              window.localStorage.removeItem(DISPENSADO_KEY);
            } catch {
              // sem localStorage: volta só nesta visita
            }
            setDispensado(false);
          }}
        >
          Como instalar o app do admin no celular
        </button>
      </p>
    );
  }

  // No endereço do admin, o convite do Chrome é sempre o do app do admin.
  const podeBotao = convite.canPrompt;
  const instalado = convite.installed;

  const dispensar = () => {
    try {
      window.localStorage.setItem(DISPENSADO_KEY, "1");
    } catch {
      // sem localStorage: some só nesta visita
    }
    setDispensado(true);
  };

  const instalar = async () => {
    const resultado = await promptInstall();
    if (resultado === "dismissed") setRecusou(true);
  };

  let conteudo: React.ReactNode;
  if (!noEnderecoDoAdmin) {
    // No site principal o celular acha que o /admin já é do app dos
    // peregrinos; o app do admin só instala no endereço próprio.
    const endereco = enderecoDoAppAdmin();
    conteudo = (
      <>
        <p style={s.texto}>
          Ele fica no endereço <strong>admin.caminhodoperdao.com.br</strong>. Abra esse endereço
          no {plataforma.os === "ios" ? "Safari" : "Chrome"}, entre com o mesmo login e siga os
          passos que aparecem lá.
        </p>
        {endereco && (
          <div style={s.acoes}>
            <a href={endereco} style={{ ...s.botao, textDecoration: "none" }}>
              Abrir o endereço do admin
            </a>
          </div>
        )}
      </>
    );
  } else if (instalado) {
    conteudo = (
      <p style={s.texto} role="status">
        Pronto! Procure o ícone verde <strong>ADMIN</strong> na tela de início do celular.
      </p>
    );
  } else if (plataforma.inAppBrowser) {
    conteudo = (
      <p style={s.texto}>
        Este navegador (de dentro de outro app) não instala nada. Abra este endereço no{" "}
        {plataforma.os === "ios" ? "Safari" : "Chrome"} e volte aqui.
      </p>
    );
  } else if (plataforma.os === "ios") {
    conteudo = (
      <ol style={s.passos}>
        {plataforma.iosNotSafari && <li>Abra esta tela no Safari.</li>}
        <li>
          Toque em Compartilhar
          <Icone>
            <ShareIcon size={20} />
          </Icone>
          (embaixo, ou em cima no iPad).
        </li>
        <li>
          Toque em <strong>Adicionar à Tela de Início</strong>
          <Icone>
            <AddSquareIcon size={20} />
          </Icone>
          e depois em <strong>Adicionar</strong>.
        </li>
      </ol>
    );
  } else if (podeBotao) {
    conteudo = (
      <div style={s.acoes}>
        <button type="button" style={s.botao} onClick={instalar}>
          Instalar o app do admin
        </button>
      </div>
    );
  } else if (plataforma.os === "android") {
    conteudo = (
      <ol style={s.passos}>
        {recusou && <li>Tudo bem. Se mudar de ideia, é pelo menu:</li>}
        {plataforma.androidNotChrome && <li>Abra esta tela no Chrome.</li>}
        <li>
          Toque nos três pontinhos
          <Icone>
            <DotsVerticalIcon size={20} />
          </Icone>
          no canto de cima.
        </li>
        <li>
          Toque em <strong>Instalar app</strong> (ou <strong>Adicionar à tela inicial</strong>).
        </li>
        <li>Confira se o nome é &quot;Admin · Caminho do Perdão&quot; e confirme.</li>
      </ol>
    );
  } else {
    conteudo = (
      <p style={s.texto}>
        Abra esta tela no celular para instalar lá. No computador, o Chrome mostra um ícone de
        instalar na barra de endereço.
      </p>
    );
  }

  return (
    <section style={s.card} aria-label="Instalar o app do admin">
      <img src="/icons/admin-icon-192.png" alt="" style={s.icone} />
      <div style={s.corpo}>
        <p style={s.titulo}>Instale o app do admin no celular</p>
        <p style={s.texto}>
          Um ícone próprio que abre direto neste painel, separado do app dos peregrinos. Ele
          continua pedindo o seu login.
        </p>
        {conteudo}
        {!instalado && (
          <div style={s.acoes}>
            <button type="button" style={s.dispensar} onClick={dispensar}>
              Esconder
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

export default InstalarAppAdmin;
