/**
 * Link do WhatsApp da organização. A API sorteia o próximo número da fila de
 * atendimento; sem resposta, cai no número padrão. Usado pelo rodapé da home e
 * pela aba "Mais" do app.
 */
const DEFAULT_WA_NUMBER = "5516982221415";
const DEFAULT_WA_MESSAGE = "Olá! Vim pelo site e preciso de ajuda.";
const DEPOIMENTO_MESSAGE =
  "Olá! Gostaria de deixar meu depoimento sobre o Caminho do Perdão.";

export const getNextWhatsappUrl = async (opts?: { depoimento?: boolean }) => {
  const message = opts?.depoimento ? DEPOIMENTO_MESSAGE : DEFAULT_WA_MESSAGE;
  try {
    const response = await fetch(
      `/api/whatsapp/next?message=${encodeURIComponent(message)}`
    );
    if (response.ok) {
      const data = (await response.json()) as { waUrl?: string };
      if (data.waUrl) {
        return data.waUrl;
      }
    }
  } catch {
    // fallback below
  }

  return `https://api.whatsapp.com/send/?phone=${DEFAULT_WA_NUMBER}&text=${encodeURIComponent(
    message
  )}&type=phone_number&app_absent=0`;
};
