// A stand-in for Stripe.js in the browser tests (spec 23.5, layer a). The
// tests serve this file for every https://js.stripe.com/** request, so no
// test reaches Stripe. It draws the card fields as plain labelled inputs in
// the colours, sizes and font the page passed in its Appearance (so the
// screenshots show what the themed fields look like), and answers
// submit/confirm calls with what the test scripted.
//
// Scripting, from a test (before or after the page loads):
//
//   window.__stripeStub = {
//     confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "insufficient_funds" } }, "succeeded"],
//     setup: ["succeeded"],              // confirmSetup answers, in order
//     retrieve: "requires_action",      // retrievePaymentIntent's status
//     delayMs: 0,                       // how long each confirm takes
//   };
//
// An answer is "succeeded", "processing", "3ds" (a bank check window with
// Complete and Fail buttons; Fail answers payment_intent_authentication_failure),
// or a whole Stripe.js result object. Every call is recorded in
// window.__stripeStub.calls: [{ fn, args }].
//
// Card numbers typed into the stub decide nothing; the script does. A
// field is "complete" with 15 or more digits in the number, a MM / YY
// expiry and a 3 or 4 digit security code.
(function () {
  const S = (window.__stripeStub = Object.assign({ confirm: [], setup: [], calls: [], delayMs: 0, loaded: true }, window.__stripeStub || {}));
  // Calls survive a page change in the same tab (a form that navigates on success).
  const KEPT = "__stripeStubCalls";
  try {
    S.calls = JSON.parse(sessionStorage.getItem(KEPT) || "[]").concat(S.calls || []);
  } catch {
    S.calls = S.calls || [];
  }
  const record = (fn, args) => {
    S.calls.push({ fn, args: JSON.parse(JSON.stringify(args ?? null, (k, v) => (k === "elements" ? "[elements]" : v))) });
    try {
      sessionStorage.setItem(KEPT, JSON.stringify(S.calls));
    } catch {
      // storage off: this page's calls only
    }
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const next = (list) => (Array.isArray(S[list]) && S[list].length ? S[list].shift() : "succeeded");

  function css(el, rules) {
    for (const [k, v] of Object.entries(rules || {})) {
      if (v === undefined) continue;
      el.style.setProperty(k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()), String(v));
    }
  }

  function bankCheck() {
    return new Promise((resolve) => {
      const scrim = document.createElement("div");
      scrim.setAttribute("data-testid", "stub-3ds");
      css(scrim, { position: "fixed", inset: "0", background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: "2147483647" });
      const box = document.createElement("div");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-label", "Your bank's check");
      css(box, { width: "390px", maxWidth: "92vw", background: "#ffffff", color: "#111111", borderRadius: "8px", padding: "24px", fontFamily: "system-ui, sans-serif", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" });
      box.innerHTML =
        '<p style="font-size:13px;color:#555;margin:0 0 8px">Test bank</p><h2 style="font-size:18px;margin:0 0 8px">Confirm this payment</h2><p style="font-size:14px;margin:0 0 20px">This is a stand-in for the window your bank shows. It is not part of CoderHelm.</p>';
      const row = document.createElement("div");
      css(row, { display: "flex", gap: "8px" });
      const mk = (label, ok) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        css(b, { padding: "8px 14px", borderRadius: "6px", border: "1px solid #888", background: ok ? "#111" : "#fff", color: ok ? "#fff" : "#111", cursor: "pointer" });
        b.onclick = () => {
          scrim.remove();
          resolve(ok);
        };
        return b;
      };
      row.append(mk("Complete", true), mk("Fail", false));
      box.append(row);
      scrim.append(box);
      document.body.append(scrim);
    });
  }

  async function answer(kind, answerOf) {
    if (S.delayMs) await wait(S.delayMs);
    let a = answerOf;
    if (a === "3ds") a = (await bankCheck()) ? "succeeded" : { error: { type: "invalid_request_error", code: "payment_intent_authentication_failure" } };
    if (typeof a === "string") {
      const pm = "pm_TEST_VISA";
      return kind === "setup" ? { setupIntent: { id: "seti_TEST_0001", status: a, payment_method: pm } } : { paymentIntent: { id: "pi_TEST_0001", status: a, payment_method: pm } };
    }
    return a;
  }

  function PaymentElement(group, opts) {
    const handlers = {};
    let root = null;
    const inputs = {};
    let state = { complete: false, empty: true };
    const el = {
      _opts: opts,
      on(ev, fn) {
        (handlers[ev] = handlers[ev] || []).push(fn);
        return el;
      },
      emit(ev, data) {
        (handlers[ev] || []).forEach((fn) => fn(data));
      },
      mount(target) {
        const host = typeof target === "string" ? document.querySelector(target) : target;
        root = document.createElement("div");
        root.setAttribute("data-testid", "stub-payment-element");
        host.append(root);
        draw();
        setTimeout(() => el.emit("ready", { elementType: "payment" }), S.readyDelayMs ?? 30);
      },
      update(o) {
        Object.assign(opts, o || {});
        if (o && "readOnly" in o) Object.values(inputs).forEach((i) => (i.readOnly = !!o.readOnly));
      },
      focus() {
        inputs.number && inputs.number.focus();
      },
      blur() {},
      clear() {
        Object.values(inputs).forEach((i) => (i.value = ""));
        check();
      },
      destroy() {
        root && root.remove();
      },
      unmount() {
        root && root.remove();
      },
      showErrors() {
        for (const [k, i] of Object.entries(inputs)) {
          const ok = valid(k, i.value);
          i.setAttribute("aria-invalid", ok ? "false" : "true");
          const msg = root.querySelector(`[data-error="${k}"]`);
          if (msg) msg.textContent = ok ? "" : k === "number" ? "Your card number is incomplete." : k === "expiry" ? "Your card's expiration date is incomplete." : "Your card's security code is incomplete.";
          if (!ok) css(i, { borderColor: (group.appearance.variables || {}).colorDanger });
        }
      },
      get state() {
        return state;
      },
    };
    const digits = (v) => v.replace(/\D/g, "");
    function valid(k, v) {
      if (k === "number") return digits(v).length >= 15;
      if (k === "expiry") return /^\d{2}\s*\/\s*\d{2}$/.test(v.trim());
      return /^\d{3,4}$/.test(v.trim());
    }
    function check() {
      const complete = Object.entries(inputs).every(([k, i]) => valid(k, i.value));
      const empty = Object.values(inputs).every((i) => !i.value);
      state = { complete, empty };
      el.emit("change", { elementType: "payment", complete, empty, value: { type: "card" } });
    }
    function draw() {
      const a = group.appearance || {};
      const v = a.variables || {};
      const r = a.rules || {};
      root.innerHTML = "";
      css(root, { fontFamily: v.fontFamily, fontSize: v.fontSizeBase, color: v.colorText, display: "flex", flexDirection: "column", gap: v.gridRowSpacing || "16px" });
      const field = (key, label, ac, placeholder) => {
        const wrap = document.createElement("div");
        const id = "stub-" + key + "-" + Math.random().toString(36).slice(2, 7);
        const l = document.createElement("label");
        l.htmlFor = id;
        l.textContent = label;
        css(l, { display: "block" });
        css(l, r[".Label"]);
        const i = document.createElement("input");
        i.id = id;
        i.autocomplete = ac;
        i.inputMode = "numeric";
        i.placeholder = placeholder;
        css(i, { display: "block", width: "100%", boxSizing: "border-box", background: v.colorBackground, color: v.colorText, borderRadius: v.borderRadius, fontFamily: "inherit", fontSize: v.fontSizeBase, lineHeight: v.fontLineHeight, outline: "none" });
        css(i, r[".Input"]);
        i.addEventListener("focus", () => css(i, r[".Input:focus"]));
        i.addEventListener("blur", () => {
          css(i, { outline: "none" });
          css(i, { border: (r[".Input"] || {}).border });
        });
        i.addEventListener("input", check);
        const err = document.createElement("p");
        err.setAttribute("data-error", key);
        err.setAttribute("role", "alert");
        css(err, { margin: "0" });
        css(err, r[".Error"]);
        if (!err.style.color) css(err, { color: v.colorDanger });
        inputs[key] = i;
        wrap.append(l, i, err);
        return wrap;
      };
      root.append(field("number", "Card number", "cc-number", "1234 1234 1234 1234"));
      const row = document.createElement("div");
      css(row, { display: "grid", gridTemplateColumns: "1fr 1fr", gap: v.gridColumnSpacing || "12px" });
      row.append(field("expiry", "Expiration date", "cc-exp", "MM / YY"), field("cvc", "Security code", "cc-csc", "CVC"));
      root.append(row);
      // Stripe's own consent text, unless the page turned it off (terms: never).
      const terms = (opts && opts.terms) || {};
      if (terms.card !== "never" && (group.options.mode !== "payment" || group.options.setupFutureUsage)) {
        const t = document.createElement("p");
        t.textContent = "By providing your card information, you allow CoderHelm to charge your card for future payments in accordance with their terms.";
        css(t, { margin: "0", color: v.colorTextSecondary });
        css(t, r[".TermsText"]);
        root.append(t);
      }
    }
    return el;
  }

  function Elements(options) {
    const group = {
      options: Object.assign({}, options),
      appearance: (options && options.appearance) || {},
      element: null,
      create(type, opts) {
        record("elements.create", { type, opts });
        group.element = PaymentElement(group, Object.assign({}, opts));
        return group.element;
      },
      getElement() {
        return group.element;
      },
      update(o) {
        record("elements.update", o && o.appearance ? { appearance: true, amount: o.amount } : o);
        Object.assign(group.options, o || {});
        if (o && o.appearance) {
          group.appearance = o.appearance;
        }
      },
      async submit() {
        record("elements.submit", null);
        const el = group.element;
        if (!el || !el.state.complete) {
          el && el.showErrors();
          return { error: { type: "validation_error", code: "incomplete", message: "Your card details are incomplete." } };
        }
        return {};
      },
      fetchUpdates() {
        return Promise.resolve({});
      },
    };
    S.lastElements = group;
    return group;
  }

  function Stripe(key, opts) {
    record("Stripe", { key: String(key).slice(0, 8), opts });
    return {
      elements(options) {
        record("elements", { ...(options || {}), appearance: options && options.appearance ? "[appearance]" : undefined });
        S.lastAppearance = options && options.appearance;
        return Elements(options);
      },
      async confirmPayment(args) {
        record("confirmPayment", { clientSecret: args.clientSecret, confirmParams: args.confirmParams, redirect: args.redirect });
        return answer("payment", next("confirm"));
      },
      async confirmSetup(args) {
        record("confirmSetup", { clientSecret: args.clientSecret, confirmParams: args.confirmParams, redirect: args.redirect });
        return answer("setup", next("setup"));
      },
      async handleNextAction(args) {
        record("handleNextAction", args);
        return answer("payment", next("confirm"));
      },
      async retrievePaymentIntent(secret) {
        record("retrievePaymentIntent", { secret });
        return { paymentIntent: { id: "pi_TEST_0001", status: S.retrieve || "requires_payment_method" } };
      },
      _registerWrapper() {},
    };
  }
  Stripe.version = "endive";
  window.Stripe = Stripe;
})();
