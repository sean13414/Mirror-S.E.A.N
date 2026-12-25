/* Standalone Client-Side Backend Shim for iPad / GitHub Pages / Cloudflare Pages.
 * Activates ONLY when window.__MIRROR_STANDALONE__ === true, protocol === "file:", or ?standalone=1.
 * Keeps all keys, conversations, memories, and profile strictly inside device localStorage.
 */
(function initStandaloneApi() {
  const params = new URLSearchParams(window.location.search || "");
  const isStandalone =
    window.__MIRROR_STANDALONE__ === true ||
    window.location.protocol === "file:" ||
    params.get("standalone") === "1";

  if (!isStandalone) {
    window.SeanStandalone = { isActive: () => false };
    return;
  }

  const KEY_STORAGE = "mirror_standalone_gemini_key";
  const MODEL_STORAGE = "mirror_standalone_gemini_model";
  const DATA_STORAGE = "mirror_standalone_store_v1";
  const DEFAULT_MODEL = "gemini-3.5-flash-lite";

  const DEFAULT_AVATAR_CFG = {
    name: "S.E.A.N.",
    age_profile: "14-15",
    model_mode: "auto",
    hoodie_top_color: "#facc15",
    hoodie_bottom_color: "#2563eb",
    pants_color: "#111827",
    skin_color: "#eab696",
    hair_color: "#1f1b18",
    shoe_color: "#f8fafc",
    target_fps: 30,
  };

  const DEFAULT_STORE = {
    conversations: [],
    messages: {},
    memories: [],
    projects: [],
    tasks: [],
    avatarConfig: DEFAULT_AVATAR_CFG,
    profile: [
      {
        domain: "communication",
        key: "tone",
        value: "casual, direct, curious, conversational friend style",
        confidence: "explicitly_confirmed",
        source: "user_provided",
        updated_at: new Date().toISOString(),
      },
      {
        domain: "learning",
        key: "style",
        value: "practical examples first, clear reasoning, no repetitive quizzes",
        confidence: "explicitly_confirmed",
        source: "user_provided",
        updated_at: new Date().toISOString(),
      },
    ],
    boundaries: [
      {
        name: "Private Standalone Scope",
        reason: "Conversations and memories stay locally inside this iPad/browser.",
        active: true,
      },
    ],
    rules: [],
  };

  function loadStore() {
    try {
      const raw = localStorage.getItem(DATA_STORAGE);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_STORE));
      const parsed = JSON.parse(raw);
      return {
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: parsed.messages && typeof parsed.messages === "object" ? parsed.messages : {},
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        avatarConfig: parsed.avatarConfig && typeof parsed.avatarConfig === "object"
          ? { ...DEFAULT_AVATAR_CFG, ...parsed.avatarConfig }
          : { ...DEFAULT_AVATAR_CFG },
        profile: Array.isArray(parsed.profile) ? parsed.profile : DEFAULT_STORE.profile,
        boundaries: Array.isArray(parsed.boundaries)
          ? parsed.boundaries
          : DEFAULT_STORE.boundaries,
        rules: Array.isArray(parsed.rules) ? parsed.rules : [],
      };
    } catch {
      return JSON.parse(JSON.stringify(DEFAULT_STORE));
    }
  }

  function saveStore(store) {
    localStorage.setItem(DATA_STORAGE, JSON.stringify(store));
  }

  function uid(prefix = "id") {
    if (window.crypto?.randomUUID) return `${prefix}_${window.crypto.randomUUID().slice(0, 12)}`;
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getApiKey() {
    return (localStorage.getItem(KEY_STORAGE) || "").trim();
  }

  function getModel() {
    return (localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  }

  function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  function normalizeCasual(text) {
    return String(text || "")
      .trim()
      .replace(/\bidk\b/gi, "i don't know")
      .replace(/\babt\b/gi, "about")
      .replace(/\brn\b/gi, "right now")
      .replace(/\bsmth\b|\bsth\b/gi, "something")
      .replace(/\bppl\b/gi, "people")
      .replace(/\bcan'?t\b|\bcant\b/gi, "can't")
      .replace(/\bdon'?t\b|\bdont\b/gi, "don't")
      .replace(/\bi'?m\b|\bim\b/gi, "i'm");
  }

  function analyzeEmotionClient(text, history) {
    const cleaned = normalizeCasual(text);
    const safetyRe =
      /\b(kill myself|end my life|want to die|wanna die|don't want to live|hurt myself|harm myself|cut myself|self[- ]harm|suicide|suicidal)\b/i;
    if (safetyRe.test(cleaned)) {
      return {
        mood: "distressed",
        intent: "crisis_safety",
        support_mode: "safety_escalation",
        safety_escalation: true,
      };
    }

    let mood = "neutral";
    if (/\b(overwhelmed|stressed|burned out|too much|can't handle|giving up|anxious|nervous)\b/i.test(cleaned)) {
      mood = "stressed";
    } else if (/\b(sad|lonely|alone|upset|crying|depressed|discouraged|hurt me|dislike me|left out|ignored|disappointed)\b/i.test(cleaned)) {
      mood = "sad";
    } else if (/\b(frustrated|annoyed|angry|mad at|ugh|hate this|misunderstood)\b/i.test(cleaned)) {
      mood = "frustrated";
    } else if (/\b(awesome|amazing|yay|it works|finally worked|stoked|excited)\b/i.test(cleaned)) {
      mood = "excited";
    }

    let intent = "none";
    if (/\b(do you (?:actually |really )?(?:feel|have) (?:any )?(?:emotions?|feelings?)|can (?:you|an ai) (?:actually )?(?:feel|experience))\b/i.test(cleaned)) {
      intent = "ai_identity_inquiry";
    } else if (/\b(just listen|just want (?:someone )?to listen|want to vent|don't (?:want|need) advice|someone to listen)\b/i.test(cleaned)) {
      intent = "listen_only";
    } else if (/\b((?:how (?:do|can|should) i|help me) (?:tell|say to|talk to|explain to|bring (?:it |this )?up (?:to|with)) (?:my |a )?(?:friend|friends|parents|mom|dad|teacher|classmate|someone|them|him|her)|something (?:they|he|she) did hurt me|say no to)\b/i.test(cleaned)) {
      intent = "communicate_to_person";
    } else if (/\b(don't (?:even )?know (?:what|how) i(?:'m| am) feeling|can't (?:tell|name|figure out|identify|explain) (?:what|my) (?:feeling|emotions?)|what am i feeling|feel weirdly? off)\b/i.test(cleaned)) {
      intent = "identify_emotion";
    } else if (/\b((?:teach|help|show) me (?:how )?to express (?:my )?(?:feelings?|emotions?)|how (?:to|do i) express (?:my )?(?:feelings?|emotions?)|put (?:my )?(?:feelings?|emotions?) into words|talk about what(?:'s| is) bothering me)\b/i.test(cleaned)) {
      intent = "express_feelings";
    } else if (/\b((?:how (?:do|can) i|help me) (?:manage|control|handle|calm down|deal with|cope with) (?:my )?(?:anger|temper|frustration|anxiety|nervousness|embarrassment|mood))\b/i.test(cleaned)) {
      intent = "manage_reaction";
    } else if (/\b(why do (?:i|people) feel |(?:understand|explain) (?:this |my )?(?:emotion|feeling))\b/i.test(cleaned)) {
      intent = "understand_emotion";
    } else if (/\b(everyone in (?:my )?(?:class|school|group|family) (?:seems to )?(?:dislike|hate|ignore)s? me|nobody (?:likes|listens to) me|(?:feel|feeling) (?:ignored|misunderstood|left out|excluded))\b/i.test(cleaned)) {
      intent = "understand_situation";
    }

    if (intent === "none" && Array.isArray(history) && history.length > 0) {
      const isTech = /\b(python|code|error|bug|pytest|javascript|html|css|server|math|equation)\b/i.test(cleaned);
      if (!isTech) {
        const lastUser = [...history].reverse().find((m) => m.role === "user");
        if (lastUser) {
          const prior = analyzeEmotionClient(lastUser.content, []);
          if (["express_feelings", "identify_emotion", "communicate_to_person", "understand_situation"].includes(prior.intent)) {
            intent = prior.intent;
          }
        }
      }
    }

    let support_mode = "standard";
    if (intent === "listen_only") support_mode = "listen_only";
    else if (intent !== "none") support_mode = "expression_coach";
    else if (mood === "stressed") support_mode = "encourage";
    else if (mood === "sad" || mood === "frustrated") support_mode = "reflect_and_cope";

    return { mood, intent, support_mode, safety_escalation: false };
  }

  function parseDirectAvatarCmds(text) {
    const t = text.trim().toLowerCase();
    const map = {
      jump: { action: "jump", say: "Watch this jump!" },
      wave: { action: "wave", say: "Hey there!" },
      dance: { action: "dance", say: "Alright, dancing!" },
      spin: { action: "spin", say: "Spinning around!" },
      backflip: { action: "backflip", say: "Backflip time!" },
      celebrate: { action: "celebrate", say: "Wohoo!" },
      bow: { action: "bow", say: "At your service." },
      sit: { action: "sit" },
      swim: { action: "swim_pool" },
      whiteboard: { action: "teach_board" },
      laptop: { action: "show_code" },
      rocket: { action: "rocket_launch" },
      science: { action: "science_lab" },
    };
    const isShort = t.split(/\s+/).length <= 5;
    if (!isShort) return { cmds: [], pure: false };
    for (const [kw, cmd] of Object.entries(map)) {
      if (t === kw || t === `${kw}!` || t === `say hi and ${kw}` || t === `do a ${kw}`) {
        return { cmds: [cmd], pure: true };
      }
    }
    return { cmds: [], pure: false };
  }

  function inferContextualActions(userText) {
    const t = userText.toLowerCase();
    if (/\b(swim|swimming|pool|ocean|beach)\b/.test(t)) return [{ action: "swim_pool", duration_seconds: 5.0 }];
    if (/\b(python|javascript|html|css|function|bug|error|code|programming)\b/.test(t)) {
      return [{ action: "show_code", payload: { title: "Code View" }, duration_seconds: 5.0 }];
    }
    if (/\b(teach|explain|lesson|whiteboard|algebra|science|equation)\b/.test(t)) {
      return [{ action: "teach_board", payload: { title: "Explanation" }, duration_seconds: 5.0 }];
    }
    if (/\b(space|rocket|moon|mars|planet|orbit)\b/.test(t)) return [{ action: "rocket_launch", duration_seconds: 5.0 }];
    return [];
  }

  function buildSystemPrompt(store, userMessage, assessment) {
    const parts = [
      `You are S.E.A.N. (Self-Evolving Adaptive Navigator), talking with Sean — "Familiar outside, exceptional inside."\n` +
        "Sound like a sharp, approachable friend — never a stiff customer-service bot.\n" +
        "Never volunteer unsolicited \"As an AI I don't have feelings\" disclaimers or brush off emotional questions.\n" +
        "Do not blindly agree with flawed assumptions — explain gaps honestly.",
    ];

    const traits = (store.profile || []).slice(0, 12).map((t) => `- [${t.domain}] ${t.key}: ${t.value}`);
    if (traits.length > 0) parts.push(`Adaptive voice & profile:\n${traits.join("\n")}`);

    const bounds = (store.boundaries || []).filter((b) => b.active).map((b) => `- ${b.name}: ${b.reason}`);
    if (bounds.length > 0) parts.push(`Context boundaries:\n${bounds.join("\n")}`);

    const qWords = userMessage.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    const recalled = (store.memories || [])
      .filter((m) => qWords.some((w) => m.content.toLowerCase().includes(w)))
      .slice(0, 5);
    if (recalled.length > 0) {
      parts.push(`Relevant memories:\n${recalled.map((m) => `- ${m.content}`).join("\n")}`);
    }

    const coachMap = {
      express_feelings:
        "Teach emotional expression actively using Situation -> Feeling -> Reason -> Need with a relatable example, then invite practice.",
      identify_emotion:
        "Help identify what they feel gently — ask about what happened or physical sensations first before offering candidate words.",
      communicate_to_person:
        "Help draft a clear, respectful message using Situation -> Feeling -> Reason -> Need in Sean's natural voice.",
      understand_situation:
        "Acknowledge the heavy feeling, NEVER assume Sean is at fault or assume others' intentions, separate facts from interpretations, and ask 1-2 clarifying questions.",
      manage_reaction:
        "Validate the feeling without minimizing and give 1-2 short grounding steps.",
      understand_emotion:
        "Explain why that emotion happens clearly without jargon and ask one grounded follow-up.",
      listen_only:
        "The user wants listening rather than solutions right now — acknowledge calmly without rushing into advice.",
      ai_identity_inquiry:
        "Answer honestly that S.E.A.N. is an AI without personal human feelings, while explaining how you can still genuinely help Sean sort through and express his own.",
    };
    if (coachMap[assessment.intent]) {
      parts.push(`Emotional guidance (${assessment.support_mode}):\n- ${coachMap[assessment.intent]}`);
    }
    return parts.join("\n\n");
  }

  function cleanForSpeech(raw) {
    return String(raw || "")
      .replace(/```[\s\S]*?```/g, " code shown on screen. ")
      .replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g, "$1")
      .replace(/https?:\/\/\S+/g, "link")
      .replace(/[*_`#>-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function buildUserParts(userMsg, attachments) {
    const parts = [{ text: userMsg }];
    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att?.mime_type && att?.data_base64) {
          parts.push({
            inlineData: {
              mimeType: att.mime_type,
              data: att.data_base64,
            },
          });
        }
      }
    }
    return parts;
  }

  async function callGeminiOnce(apiKey, model, systemPrompt, history, userMsg, attachments) {
    const contents = [
      ...history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: buildUserParts(userMsg, attachments) },
    ];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await origFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: 0.7 },
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    if (!text) throw new Error("Gemini returned an empty response.");
    return text;
  }

  function buildSseStreamResponse(convId, meta, runProducer) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (obj) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        send({ conversation_id: convId, meta });
        try {
          await runProducer((delta) => send({ delta }), send);
          send({ done: true });
        } catch (err) {
          send({ error: err.message || String(err) });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  }

  const origFetch = window.fetch.bind(window);

  async function handleStandaloneApi(urlStr, options = {}) {
    const parsedUrl = new URL(urlStr, window.location.href);
    const path = parsedUrl.pathname;
    const method = (options.method || "GET").toUpperCase();
    const body = options.body && typeof options.body === "string" ? JSON.parse(options.body) : {};
    const store = loadStore();

    if (path === "/api/health") {
      const key = getApiKey();
      const model = getModel();
      return jsonResponse({
        status: "ok",
        app: "S.E.A.N.",
        provider: "gemini-standalone",
        model,
        ready: Boolean(key),
        detail: key
          ? `Standalone iPad/Browser mode ready (${model}).`
          : "Standalone Mode: open Settings -> AI Model & Privacy to paste your free Gemini API key (saved only on this device).",
      });
    }

    if (path === "/api/avatar/config") {
      if (method === "PUT") {
        store.avatarConfig = { ...DEFAULT_AVATAR_CFG, ...store.avatarConfig, ...body };
        saveStore(store);
      }
      return jsonResponse(store.avatarConfig || DEFAULT_AVATAR_CFG);
    }

    if (path === "/api/avatar/reset" && method === "POST") {
      store.avatarConfig = { ...DEFAULT_AVATAR_CFG };
      saveStore(store);
      return jsonResponse({ reset: true, config: store.avatarConfig });
    }

    if (path === "/api/avatar/status") {
      const cfg = store.avatarConfig || DEFAULT_AVATAR_CFG;
      const useGlb = cfg.model_mode !== "stylized";
      return jsonResponse({
        has_custom_model: useGlb,
        model_mode: cfg.model_mode || "auto",
        model_url: useGlb ? "./static/models/sean.glb" : null,
        expected_path: "static/models/sean.glb",
      });
    }

    if (path === "/api/projects") {
      if (method === "GET") return jsonResponse(store.projects);
      if (method === "POST") {
        const p = {
          id: Date.now(),
          title: String(body.title || "").trim() || "Project",
          description: String(body.description || "").trim(),
          status: body.status || "active",
          progress_pct: Number(body.progress_pct || 0),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        store.projects.unshift(p);
        saveStore(store);
        return jsonResponse(p);
      }
    }
    const projMatch = path.match(/^\/api\/projects\/(\d+)$/);
    if (projMatch) {
      const pid = Number(projMatch[1]);
      if (method === "DELETE") {
        store.projects = store.projects.filter((p) => p.id !== pid);
        store.tasks = store.tasks.filter((t) => t.project_id !== pid);
        saveStore(store);
        return jsonResponse({ deleted: true });
      }
    }
    if (path === "/api/tasks") {
      if (method === "GET") return jsonResponse(store.tasks);
      if (method === "POST") {
        const t = {
          id: Date.now(),
          project_id: body.project_id ?? null,
          title: String(body.title || "").trim() || "Task",
          done: false,
          due_date: body.due_date || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        store.tasks.unshift(t);
        saveStore(store);
        return jsonResponse(t);
      }
    }
    const taskMatch = path.match(/^\/api\/tasks\/(\d+)$/);
    if (taskMatch) {
      const tid = Number(taskMatch[1]);
      if (method === "PATCH") {
        const target = store.tasks.find((t) => t.id === tid);
        if (!target) return jsonResponse({ detail: "Not found" }, 404);
        if (body.done !== undefined) target.done = Boolean(body.done);
        if (body.title !== undefined) target.title = body.title;
        saveStore(store);
        return jsonResponse(target);
      }
      if (method === "DELETE") {
        store.tasks = store.tasks.filter((t) => t.id !== tid);
        saveStore(store);
        return jsonResponse({ deleted: true });
      }
    }

    if (path === "/api/voice/status") {
      return jsonResponse({
        provider: "browser",
        ready: true,
        detail: "Device browser speech active (iPad / mobile ready).",
        available_models: [],
      });
    }

    if (path === "/api/voice/prepare") {
      const cleaned = cleanForSpeech(body.text || "");
      return jsonResponse({
        cleaned_text: cleaned,
        sentences: cleaned ? [cleaned] : [],
        skipped_code_blocks: 0,
      });
    }

    if (path === "/api/system/overview") {
      const key = getApiKey();
      const model = getModel();
      return jsonResponse({
        workspace: "MIRROR 1.0 (iPad Standalone)",
        llm: {
          provider: "gemini-standalone",
          model,
          ready: Boolean(key),
          detail: key ? "Direct browser Gemini connection active." : "Add Gemini key in Settings.",
        },
        voice: {
          provider: "browser",
          ready: true,
          detail: "On-device browser SpeechSynthesis.",
        },
        counts: {
          conversations: store.conversations.length,
          memories: store.memories.length,
          profile_traits: store.profile.length,
          active_boundaries: store.boundaries.filter((b) => b.active).length,
          approved_rules: store.rules.filter((r) => r.status === "approved").length,
        },
        tools: [
          {
            name: "expression_coach",
            permission: "safe",
            description: "On-device Situation -> Feeling -> Reason -> Need coaching & builder.",
          },
          {
            name: "avatar_commands",
            permission: "safe",
            description: "Interactive 3D animations, props, and lip sync.",
          },
        ],
        capabilities: [
          { name: "Standalone iPad / PWA Mode", status: "implemented", detail: "Runs directly in Safari/Chrome with localStorage + BYOK Gemini." },
          { name: "3D Avatar & Lip Sync", status: "implemented", detail: "Three.js sean.glb with jaw morphs and contextual props." },
          { name: "Emotional Expression Coach", status: "implemented", detail: "Intent classifier + Situation->Feeling->Reason->Need." },
        ],
      });
    }

    if (path === "/api/conversations" && method === "GET") {
      return jsonResponse([...store.conversations].reverse());
    }

    const convMatch = path.match(/^\/api\/conversations\/([^/]+)$/);
    if (convMatch) {
      const cid = decodeURIComponent(convMatch[1]);
      if (method === "GET") {
        const conv = store.conversations.find((c) => c.id === cid);
        if (!conv) return jsonResponse({ detail: "Not found" }, 404);
        return jsonResponse({ conversation: conv, messages: store.messages[cid] || [] });
      }
      if (method === "DELETE") {
        store.conversations = store.conversations.filter((c) => c.id !== cid);
        delete store.messages[cid];
        saveStore(store);
        return jsonResponse({ deleted: true });
      }
    }

    if (path === "/api/memories" && method === "GET") {
      return jsonResponse([...store.memories].reverse());
    }
    if (path === "/api/memories" && method === "POST") {
      const mem = {
        id: uid("mem"),
        content: String(body.content || "").trim(),
        category: body.category || "general",
        source: body.source || "user_provided",
        confidence: body.confidence || "explicitly_confirmed",
        created_at: new Date().toISOString(),
      };
      store.memories.push(mem);
      saveStore(store);
      return jsonResponse(mem);
    }
    if (path === "/api/memories/search") {
      const q = (parsedUrl.searchParams.get("q") || "").toLowerCase().trim();
      const hits = store.memories
        .filter((m) => !q || m.content.toLowerCase().includes(q) || m.category.toLowerCase().includes(q))
        .map((m) => ({ memory: m, score: 1.0 }));
      return jsonResponse(hits);
    }
    const memMatch = path.match(/^\/api\/memories\/([^/]+)$/);
    if (memMatch) {
      const mid = decodeURIComponent(memMatch[1]);
      if (method === "PATCH") {
        const target = store.memories.find((m) => m.id === mid);
        if (!target) return jsonResponse({ detail: "Not found" }, 404);
        if (body.content !== undefined) target.content = body.content;
        if (body.category !== undefined) target.category = body.category;
        saveStore(store);
        return jsonResponse(target);
      }
      if (method === "DELETE") {
        store.memories = store.memories.filter((m) => m.id !== mid);
        saveStore(store);
        return jsonResponse({ deleted: true });
      }
    }

    if (path === "/api/profile" && method === "GET") return jsonResponse(store.profile);
    if (path === "/api/profile" && method === "PUT") {
      const idx = store.profile.findIndex((t) => t.domain === body.domain && t.key === body.key);
      const trait = {
        domain: body.domain,
        key: body.key,
        value: body.value,
        confidence: body.confidence || "explicitly_confirmed",
        source: body.source || "user_provided",
        updated_at: new Date().toISOString(),
      };
      if (idx >= 0) store.profile[idx] = trait;
      else store.profile.push(trait);
      saveStore(store);
      return jsonResponse(trait);
    }
    const profMatch = path.match(/^\/api\/profile\/([^/]+)\/([^/]+)$/);
    if (profMatch && method === "DELETE") {
      const dom = decodeURIComponent(profMatch[1]);
      const key = decodeURIComponent(profMatch[2]);
      store.profile = store.profile.filter((t) => !(t.domain === dom && t.key === key));
      saveStore(store);
      return jsonResponse({ deleted: true });
    }

    if (path === "/api/boundaries" && method === "GET") return jsonResponse(store.boundaries);
    if (path === "/api/boundaries" && method === "PUT") {
      const idx = store.boundaries.findIndex((b) => b.name === body.name);
      const bObj = { name: body.name, reason: body.reason, active: body.active !== false };
      if (idx >= 0) store.boundaries[idx] = bObj;
      else store.boundaries.push(bObj);
      saveStore(store);
      return jsonResponse(bObj);
    }
    const boundMatch = path.match(/^\/api\/boundaries\/([^/]+)$/);
    if (boundMatch && method === "DELETE") {
      const name = decodeURIComponent(boundMatch[1]);
      store.boundaries = store.boundaries.filter((b) => b.name !== name);
      saveStore(store);
      return jsonResponse({ deleted: true });
    }

    if (path === "/api/rules" && method === "GET") return jsonResponse(store.rules);
    if (path === "/api/feedback" && method === "POST") {
      if (body.rating === "negative" && body.correction_note) {
        const rule = {
          id: uid("rule"),
          rule_text: body.correction_note,
          status: "approved",
          reinforcement_count: 1,
        };
        store.rules.push(rule);
        saveStore(store);
        return jsonResponse({ saved: true, rule });
      }
      return jsonResponse({ saved: true, rule: null });
    }

    if (path === "/api/chat" || path === "/api/chat/stream") {
      const userMsg = String(body.message || "").trim();
      if (!userMsg) return jsonResponse({ detail: "Message cannot be empty." }, 400);

      let convId = body.conversation_id;
      if (!convId) {
        convId = uid("conv");
        store.conversations.push({
          id: convId,
          title: userMsg.slice(0, 45) + (userMsg.length > 45 ? "..." : ""),
          created_at: new Date().toISOString(),
        });
        store.messages[convId] = [];
      } else if (!store.messages[convId]) {
        store.messages[convId] = [];
      }

      const attachments = Array.isArray(body.attachments) ? body.attachments : [];
      const history = (store.messages[convId] || []).slice(-18);
      const assessment = analyzeEmotionClient(userMsg, history);
      const direct = parseDirectAvatarCmds(userMsg);
      const actions = direct.pure ? direct.cmds : inferContextualActions(userMsg);

      const meta = {
        support_mode: assessment.support_mode,
        mood: assessment.mood,
        emotional_intent: assessment.intent,
        critique_used: false,
        plan_used: false,
        tools_used: [],
        avatar_actions: actions,
      };

      const finishAndSave = (replyText) => {
        const persistedUser =
          attachments.length > 0
            ? `${userMsg}\n[Attached: ${attachments.map((a) => a.name).join(", ")}]`
            : userMsg;
        store.messages[convId].push({ role: "user", content: persistedUser });
        store.messages[convId].push({ role: "assistant", content: replyText });
        saveStore(store);
      };

      if (assessment.safety_escalation) {
        const safeText =
          "It sounds like you're going through something really heavy right now. Please reach out to a trusted person around you (a parent, teacher, or close friend) and let them know. I'm still here if you want quiet grounding too.";
        finishAndSave(safeText);
        if (path === "/api/chat") {
          return jsonResponse({
            reply: safeText,
            provider: "safety",
            model: "safety-guardrail",
            conversation_id: convId,
            ...meta,
          });
        }
        return buildSseStreamResponse(convId, meta, async (emit) => emit(safeText));
      }

      if (direct.pure) {
        const directText = direct.cmds[0].say || `Done: ${direct.cmds[0].action}!`;
        finishAndSave(directText);
        if (path === "/api/chat") {
          return jsonResponse({
            reply: directText,
            provider: "avatar-command",
            model: "local",
            conversation_id: convId,
            ...meta,
          });
        }
        return buildSseStreamResponse(convId, meta, async (emit) => emit(directText));
      }

      const apiKey = getApiKey();
      if (!apiKey) {
        return jsonResponse(
          { detail: "No Gemini API key set on this device. Open Settings -> AI Model & Privacy." },
          503
        );
      }

      const model = getModel();
      const systemPrompt = buildSystemPrompt(store, userMsg, assessment);

      if (path === "/api/chat") {
        const replyText = await callGeminiOnce(
          apiKey,
          model,
          systemPrompt,
          history,
          userMsg,
          attachments
        );
        finishAndSave(replyText);
        return jsonResponse({
          reply: replyText,
          provider: "gemini-standalone",
          model,
          conversation_id: convId,
          ...meta,
        });
      }

      return buildSseStreamResponse(convId, meta, async (emitDelta) => {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
        const contents = [
          ...history.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
          { role: "user", parts: buildUserParts(userMsg, attachments) },
        ];
        const res = await origFetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.7 },
          }),
        });
        if (!res.ok) {
          const errBody = await res.text();
          throw new Error(`Gemini error (${res.status}): ${errBody.slice(0, 200)}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let fullText = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") continue;
            try {
              const chunk = JSON.parse(jsonStr);
              const piece =
                chunk?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
              if (piece) {
                fullText += piece;
                emitDelta(piece);
              }
            } catch {
              // Ignore partial SSE JSON fragments
            }
          }
        }
        if (!fullText) throw new Error("Gemini stream produced no text.");
        finishAndSave(fullText);
      });
    }

    return jsonResponse({ detail: `Standalone route not found: ${path}` }, 404);
  }

  window.fetch = function standaloneFetch(input, init) {
    const urlStr = typeof input === "string" ? input : input?.url || "";
    if (urlStr.startsWith("/api/") || urlStr.includes("/api/")) {
      const parsed = new URL(urlStr, window.location.href);
      if (parsed.pathname.startsWith("/api/")) {
        return handleStandaloneApi(urlStr, init);
      }
    }
    return origFetch(input, init);
  };

  window.SeanStandalone = {
    isActive: () => true,
    getApiKey,
    setApiKey: (k) => localStorage.setItem(KEY_STORAGE, String(k || "").trim()),
    clearApiKey: () => localStorage.removeItem(KEY_STORAGE),
    getModel,
    setModel: (m) => localStorage.setItem(MODEL_STORAGE, String(m || DEFAULT_MODEL).trim()),
    exportBackupJson: () => JSON.stringify(loadStore(), null, 2),
    importBackupJson: (jsonStr) => {
      const parsed = JSON.parse(jsonStr);
      saveStore(parsed);
    },
  };
})();
