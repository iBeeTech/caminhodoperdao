import React from "react";
import styled from "styled-components";
import { theme } from "../../../styles/theme";
import { clearUserToken, getUserToken, signOutUser } from "../../../utils/auth/userSession";
import { readMyQrs } from "../../../utils/checkin/myQrCache";
import { useUserSession } from "../../../utils/auth/useUserSession";
import MapaSwitch from "./MapaSwitch";

/**
 * O canto da conta, no cabeçalho.
 *
 * Deslogado: um botão "Entrar". Logado: a foto do peregrino, que abre
 * "Perfil" e "Sair".
 *
 * A foto vem de `/api/me/photo`, que exige token — então não dá para jogá-la
 * num `<img src>` direto. É buscada com `fetch`, virada em blob e guardada em
 * `sessionStorage`: sem isso, toda página do site faria um pedido de imagem só
 * para desenhar um círculo de 40px. Quem não subiu foto continua com a inicial.
 */

const c = theme.colors;

const styles: Record<string, React.CSSProperties> = {
  wrap: { position: "relative", display: "flex", alignItems: "center" },
  avatarImage: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
    borderRadius: "50%",
  },
  // O botão é a foto + a setinha. A setinha diz que a foto abre um menu: sem
  // ela, o círculo parecia só um enfeite e ninguém achava "Perfil" e "Sair".
  accountButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: 0,
    background: "none",
    border: "none",
    cursor: "pointer",
    color: c.text,
    fontFamily: "inherit",
    flexShrink: 0,
  },
  chevron: { display: "block", transition: "transform 0.2s ease" },
  chevronOpen: { transform: "rotate(180deg)" },
  avatarCircle: {
    width: 40,
    height: 40,
    flexShrink: 0,
    overflow: "hidden",
    boxSizing: "border-box",
    borderRadius: "50%",
    border: `2px solid ${c.goldDark}`,
    background: `linear-gradient(150deg, ${c.goldSoft} 0%, ${c.gold} 100%)`,
    color: "#4a3105",
    fontWeight: 800,
    fontSize: 15,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 0,
    lineHeight: 1,
  },
  menu: {
    position: "absolute",
    top: "calc(100% + 10px)",
    right: 0,
    background: "#fff",
    border: `1px solid ${c.border}`,
    borderRadius: 12,
    boxShadow: "0 12px 28px rgba(0,0,0,0.16)",
    minWidth: "min(220px, calc(100vw - 80px))",
    // Mais largo com o interruptor do mapa, mas sem passar da tela do celular
    // (o menu cresce para a esquerda a partir da foto).
    width: "min(260px, calc(100vw - 80px))",
    overflow: "hidden",
    zIndex: 1100,
  },
  menuHeader: {
    padding: "12px 14px",
    borderBottom: `1px solid ${c.border}`,
    background: c.background,
  },
  menuEmail: {
    margin: 0,
    fontSize: 12,
    color: c.muted,
    wordBreak: "break-all",
    lineHeight: 1.4,
  },
  itemHint: {
    display: "block",
    fontWeight: 400,
    fontSize: "0.76rem",
    color: c.muted,
    marginTop: 2,
  },
  item: {
    display: "block",
    width: "100%",
    textAlign: "left",
    padding: "0.7rem 0.9rem",
    color: c.text,
    textDecoration: "none",
    fontWeight: 600,
    fontSize: "0.92rem",
    background: "none",
    border: "none",
    cursor: "pointer",
    fontFamily: "inherit",
  },
  itemSmall: { fontWeight: 500, fontSize: "0.82rem", color: c.secondary, paddingTop: "0.2rem" },
  itemDanger: { color: "#b91c1c", borderTop: `1px solid ${c.border}` },
};

// "Entrar | Cadastrar-se" é UM botão com dois destinos, não dois botões: a
// pessoa que chega não sabe se já tem conta, e duas caixas separadas fazem
// essa dúvida virar hesitação. O divisor deixa o par visualmente junto.
//
// Styled-components (e não `style={...}`) por causa das media queries: no
// celular o cabeçalho tem logo + este par + hambúrguer, e com o tamanho de
// desktop o par empurrava o hambúrguer para fora da tela — a página ficava
// mais larga que o celular, com uma faixa branca à direita. Abaixo de 380px
// nem a versão compacta cabe, então "Cadastrar-se" sai e fica só "Entrar"; a
// tela de entrar já tem "Não tenho conta — criar agora".
const AuthBox = styled.span`
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  border-radius: 999px;
  border: 1px solid ${c.border};
  overflow: hidden;
  white-space: nowrap;
`;

const AuthEnter = styled.a`
  padding: 0.45rem 0.85rem;
  color: ${c.text};
  text-decoration: none;
  font-weight: 700;
  font-size: 0.9rem;

  @media (max-width: 480px) {
    padding: 0.55rem 0.65rem;
    font-size: 0.82rem;
  }

  @media (max-width: 420px) {
    padding: 0.55rem 0.55rem;
    font-size: 0.8rem;
  }
`;

const AuthDivider = styled.span`
  width: 1px;
  align-self: stretch;
  background: ${c.border};

  @media (max-width: 379px) {
    display: none;
  }
`;

const AuthSignup = styled.a`
  padding: 0.45rem 0.9rem;
  background: linear-gradient(150deg, ${c.gold} 0%, ${c.goldDark} 100%);
  color: #4a3105;
  text-decoration: none;
  font-weight: 800;
  font-size: 0.9rem;

  @media (max-width: 480px) {
    padding: 0.55rem 0.65rem;
    font-size: 0.82rem;
  }

  @media (max-width: 420px) {
    padding: 0.55rem 0.55rem;
    font-size: 0.8rem;
  }

  @media (max-width: 379px) {
    display: none;
  }
`;

/** Chave do cache da foto na sessão. Exportada para o perfil poder limpá-la
 * assim que a pessoa troca a imagem — senão o avatar do topo só mudaria na
 * próxima aba aberta. */
export const PHOTO_CACHE_KEY = "peregrino_photo";

async function fetchPhotoDataUrl(): Promise<string | null> {
  const token = getUserToken();
  if (!token) return null;
  try {
    const response = await fetch("/api/me/photo", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>(resolve => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

const AccountMenu: React.FC = () => {
  const { isLoggedIn, email } = useUserSession();
  const [isOpen, setIsOpen] = React.useState(false);
  // Enquanto o interruptor do mapa grava, o menu não fecha: fechado no meio,
  // a pessoa nunca veria se deu certo ou o erro.
  const isBusyRef = React.useRef(false);
  const [photoUrl, setPhotoUrl] = React.useState<string | null>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isLoggedIn) {
      setPhotoUrl(null);
      return;
    }
    const cached = sessionStorage.getItem(PHOTO_CACHE_KEY);
    if (cached) {
      // "none" é cache de ausência: sem ele, quem não tem foto refaria o pedido
      // a cada página só para receber 404 de novo.
      setPhotoUrl(cached === "none" ? null : cached);
      return;
    }
    let isActive = true;
    fetchPhotoDataUrl().then(url => {
      if (!isActive) return;
      sessionStorage.setItem(PHOTO_CACHE_KEY, url ?? "none");
      setPhotoUrl(url);
    });
    return () => {
      isActive = false;
    };
  }, [isLoggedIn]);

  React.useEffect(() => {
    if (!isOpen) return undefined;
    const handleClickOutside = (event: MouseEvent) => {
      if (isBusyRef.current) return;
      if (!wrapRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusyRef.current) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  if (!isLoggedIn) {
    return (
      <AuthBox>
        <AuthEnter href="/entrar">
          Entrar
        </AuthEnter>
        <AuthDivider aria-hidden="true" />
        {/* `?cadastro=1` abre a mesma tela já no passo de criar conta — quem
            clicou em "Cadastrar-se" não deve cair num formulário de login. */}
        <AuthSignup href="/entrar?cadastro=1">
          Cadastrar-se
        </AuthSignup>
      </AuthBox>
    );
  }

  const initial = (email?.trim()[0] || "P").toUpperCase();

  return (
    <div style={styles.wrap} ref={wrapRef}>
      <button
        type="button"
        style={styles.accountButton}
        onClick={() => {
          if (isBusyRef.current) return;
          setIsOpen(open => !open);
        }}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Minha conta"
        title={email ?? "Minha conta"}
      >
        <span style={styles.avatarCircle}>
          {photoUrl ? <img src={photoUrl} alt="" style={styles.avatarImage} /> : initial}
        </span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
          focusable="false"
          style={{ ...styles.chevron, ...(isOpen ? styles.chevronOpen : {}) }}
        >
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {isOpen && (
        <div style={styles.menu} role="menu">
          <div style={styles.menuHeader}>
            <p style={styles.menuEmail}>{email}</p>
          </div>
          {/* "Meu Caminho" também aqui, e não só na barra: a foto é o lugar
              que a pessoa procura quando quer alguma coisa "da conta dela", e
              a caminhada é justamente isso. */}
          <a href="/dashboard" role="menuitem" style={styles.item}>
            Meu Caminho
            <span style={styles.itemHint}>Sua estrada e suas medalhas</span>
          </a>
          <a
            href="/perfil"
            role="menuitem"
            style={{ ...styles.item, borderTop: `1px solid ${c.border}` }}
          >
            Perfil
            <span style={styles.itemHint}>Seus dados, sua foto e seus anos</span>
          </a>
          {/* Logo abaixo de Perfil (pedido do organizador, 17/12/2026): é o que
              a pessoa vai procurar na fila do credenciamento. */}
          <a href="/meu-qr" role="menuitem" style={styles.item}>
            Ver meu QR Code
            <span style={styles.itemHint}>Para o credenciamento na chegada</span>
          </a>
          <MapaSwitch
            onBusyChange={busy => {
              isBusyRef.current = busy;
            }}
            onSessionExpired={() => {
              clearUserToken();
              sessionStorage.removeItem(PHOTO_CACHE_KEY);
              window.location.assign("/entrar");
            }}
          />
          {/* Ver antes de ligar: o consentimento é para um mapa público, e a
              pessoa tem de poder ver o que ele mostra. */}
          <a href="/peregrinos" role="menuitem" style={{ ...styles.item, ...styles.itemSmall }}>
            Ver o mapa de peregrinos
          </a>
          <button
            type="button"
            role="menuitem"
            style={{ ...styles.item, ...styles.itemDanger }}
            onClick={() => {
              // Sair apaga os QRs guardados para usar sem sinal (o da pessoa e
              // os dos dependentes que ela inscreveu). Na fila do mosteiro, sem
              // sinal, não dá para entrar de novo: avisa antes.
              const savedQrs = readMyQrs().length;
              const warning =
                savedQrs > 1
                  ? `Ao sair, os ${savedQrs} QR codes de credenciamento guardados neste celular (o seu e os das pessoas que você inscreveu) serão apagados. Para vê-los de novo, será preciso entrar com internet. Sair mesmo assim?`
                  : "Ao sair, o QR code de credenciamento guardado neste celular será apagado. Para vê-lo de novo, será preciso entrar com internet. Sair mesmo assim?";
              if (savedQrs > 0 && !window.confirm(warning)) {
                return;
              }
              signOutUser();
              sessionStorage.removeItem(PHOTO_CACHE_KEY);
              window.location.assign("/");
            }}
          >
            Sair
          </button>
        </div>
      )}
    </div>
  );
};

export default AccountMenu;
