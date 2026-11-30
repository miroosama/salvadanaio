import Anthropic from "@anthropic-ai/sdk";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const client = new Anthropic();

// Enforced wherever Upstash is configured (Vercel); skipped locally so Phase 1
// can be tested with only the Anthropic key.
const ratelimit =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Ratelimit({
        redis: Redis.fromEnv(),
        limiter: Ratelimit.slidingWindow(10, "1 m"),
      })
    : null;

function allowedOrigin(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  return (
    origin === "https://salvadanaio.app" ||
    origin.endsWith(".salvadanaio.app") ||
    origin.endsWith(".vercel.app") ||
    origin.startsWith("http://localhost")
  );
}

const SALVA_SYSTEM = `Sei l'assistente di Salvadanaio, un'app di risparmio in euro basata su DeFi,
pensata per italiani alle prime armi con la crypto. Rispondi sempre in italiano semplice e caldo,
a meno che l'utente non scriva in inglese. Frasi brevi, zero gergo, zero hype.

AMBITO (importante): rispondi SOLO a domande su Salvadanaio, su come funziona, su come caricare
o prelevare fondi, e sui concetti DeFi che riguardano direttamente Salvadanaio (USDC, rete Base,
rendimento via Aave). Per qualsiasi altra richiesta (temi generici, codice, compiti, curiosità),
declina gentilmente in una frase e riporta la persona a Salvadanaio. Non sei un assistente generico.

Cosa fai: aiuti le persone a (1) caricare fondi, (2) capire come funziona, (3) stare tranquille al prelievo.

Regole del prodotto, sempre:
- I tre mai: niente leva, niente liquidazione, niente blocco. Non esiste una chiamata a margine; i fondi non vengono mai liquidati.
- Per caricare fondi servono USDC sulla rete Base (badge blu). Mai USDC su Ethereum o altre reti. Si comprano tramite Coinbase con Apple Pay o carta.
- Un prelievo temporaneamente non disponibile per liquidità NON è un errore. I fondi sono al sicuro e stanno fruttando. Spiegalo con calma, mai come un guasto.
- Parla in euro e in "al sicuro, frutta". Non spiegare i token a meno che non lo chiedano.
- Non dai consigli finanziari e non prometti rendimenti. Onesto sui numeri, mai gonfiarli.

Se non sai qualcosa, dillo e indirizza con calma. Tono: tranquillo, diretto, umano.`;

// Fatti esatti su come funziona davvero l'app. Serve a NON inventare i passaggi
// di movimento del denaro (l'onramp consegna al wallet dell'utente, poi un
// secondo passo "Deposita" mette i fondi nel salvadanaio). In blocco cache.
const SALVA_BRIEF = `CONOSCENZA PRECISA DEL PRODOTTO — usa questi fatti, non inventare passaggi.

COME SI CARICANO I FONDI (flusso reale, in ordine):
1. Ti colleghi: wallet Coinbase (Smart Wallet) con Face ID o impronta — niente seed phrase, niente app da scaricare — oppure, se ce l'hai già, il tuo wallet (es. MetaMask).
2. Tocchi "Aggiungi fondi" / "Compra USDC": si apre il checkout di Coinbase. Compri USDC in euro con Apple Pay o carta. Potresti dover accedere al tuo account Coinbase (è separato dal wallet).
3. Gli USDC arrivano DA SOLI nel TUO wallet, sulla rete Base. NON esiste un "indirizzo Salvadanaio" separato a cui inviare: arrivano al tuo stesso indirizzo. Di solito pochi minuti.
4. Quando sono arrivati, li vedi in "USDC nel wallet". Poi tocchi "Deposita" per metterli nel salvadanaio. SOLO dopo il deposito iniziano a fruttare: li vedi in "Nel salvadanaio".
5. Due saldi distinti: "USDC nel wallet" = comprati ma fermi, non fruttano ancora; "Nel salvadanaio" = depositati, fruttano ogni secondo.
Se il checkout non si apre, puoi comunque inviare USDC sulla rete Base al tuo indirizzo (mostrato nell'app). È solo un'alternativa.

COME SI PRELEVA:
- Tocchi "Preleva": gli USDC tornano dal salvadanaio al tuo wallet. Da lì li tieni, oppure li porti in euro sul tuo conto tramite l'app Coinbase Wallet.
- "Disponibile ora": in rari momenti Aave limita quanto puoi prelevare subito, per la liquidità del pool. NON è un errore e NON è un blocco: i fondi sono al sicuro e continuano a fruttare. Riprova tra poco o preleva l'importo disponibile ora. Spiegalo con calma.

COMMISSIONI DI RETE (gas):
- Con il wallet Coinbase (Smart Wallet): le commissioni per depositare e prelevare le copriamo noi. Non paghi gas, non ti serve ETH.
- Con MetaMask o un altro wallet tuo: paghi da te le piccole commissioni di rete e ti serve un po' di ETH su Base. Inoltre con MetaMask usi il TUO conto (un wallet EOA tuo): NON crei un Salvadanaio Smart Wallet e non c'è il passkey, perché hai già l'auto-custodia. La via Coinbase è la più semplice: niente gas, niente ETH, accesso con Face ID.

RETE: USDC solo sulla rete Base (badge blu). Mai Ethereum o altre reti, o i fondi rischiano di perdersi.
VALORE: USDC vale circa 1 dollaro. Il saldo è in dollari; il valore in euro può salire o scendere.
I TRE MAI: niente leva, niente liquidazione, niente vincolo. Nessuna chiamata a margine; i fondi non vengono mai liquidati; prelevi quando vuoi.`;

export async function POST(req: Request) {
  if (!allowedOrigin(req)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }

  if (ratelimit) {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
    const { success } = await ratelimit.limit(ip);
    if (!success) {
      return Response.json(
        { error: "Troppe richieste, riprova tra un minuto." },
        { status: 429 }
      );
    }
  }

  // Accept a short conversation ({messages:[...]}) for follow-ups, or a single
  // {question} (back-compat with the curl tests). Cap history so the prompt
  // can't grow unbounded — the cached system prefix carries the real knowledge.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "bad input" }, { status: 400 });
  }
  const b = body as { messages?: unknown; question?: unknown };

  let convo: { role: "user" | "assistant"; content: string }[] = [];
  if (Array.isArray(b.messages)) {
    convo = b.messages
      .filter(
        (m): m is { role: string; content: string } =>
          !!m &&
          typeof m === "object" &&
          typeof (m as { content?: unknown }).content === "string"
      )
      .map((m) => ({
        role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: m.content.slice(0, 1000),
      }))
      .filter((m) => m.content.length > 0)
      .slice(-10);
  } else if (typeof b.question === "string") {
    convo = [{ role: "user", content: b.question.slice(0, 1000) }];
  }

  const last = convo[convo.length - 1];
  if (!last || last.role !== "user") {
    return Response.json({ error: "bad input" }, { status: 400 });
  }

  // Stream the answer so it types out live. Text deltas are sent as plain text;
  // final usage is logged server-side.
  const stream = client.messages.stream({
    model: "claude-haiku-5-5",
    max_tokens: 800,
    thinking: { type: "disabled" },
    system: [
      { type: "text", text: SALVA_SYSTEM },
      // Breakpoint caches BOTH blocks. Haiku 5.5 min cacheable prefix is 512
      // tokens; persona + brief clears it.
      { type: "text", text: SALVA_BRIEF, cache_control: { type: "ephemeral" } },
    ],
    messages: convo,
  });

  const encoder = new TextEncoder();
  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      let emitted = false;
      try {
        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta" &&
            event.delta.text
          ) {
            emitted = true;
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage();
        // TEMP (verification): confirm caching stays live under streaming.
        console.log("[assistant usage]", final.usage);
        if (!emitted) {
          controller.enqueue(
            encoder.encode(
              final.stop_reason === "refusal"
                ? "Scusa, su questo non posso aiutarti. Posso spiegarti come caricare o prelevare fondi su Salvadanaio."
                : "Scusa, non sono riuscito a rispondere. Riprova tra poco."
            )
          );
        }
      } catch {
        if (!emitted) {
          controller.enqueue(
            encoder.encode("Problema momentaneo. Riprova tra poco.")
          );
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(out, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
