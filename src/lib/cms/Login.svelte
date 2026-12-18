<!--
  The sign-in: Kitsuden's own account (email or username, password, then the code of the second
  factor when the account has one), through the app's proxy. With `overlay` it shows over the page
  after a 401, so what was being written stays where it was.

  Signing in with Discord, Google or Twitch waits on a decision (where the session lands after
  OAuth, design question 12): until then there is no button for them.
-->
<script lang="ts">
  import { Alert, Button, Field, Input, InputOTP, PasswordInput } from "tallao";

  import { ApiError } from "#lib/api/types.ts";

  import { useCms } from "./app.svelte.ts";
  import Logo from "./Logo.svelte";

  let { demo = false, overlay = false }: { demo?: boolean; overlay?: boolean } = $props();

  const cms = useCms();

  let login = $state("");
  let password = $state("");
  let code = $state("");
  let step = $state<"password" | "code">("password");
  let busy = $state(false);
  let error = $state("");

  function why(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 401 || e.status === 400) return "El correo, el usuario o la contraseña no coinciden.";
      if (e.status === 404 && !login.includes("@")) return "Este Kitsuden solo deja entrar con el correo.";
      if (e.status === 429) return "Demasiados intentos. Espera un minuto y vuelve a probar.";
      return e.message;
    }
    return "No se pudo entrar. Vuelve a intentarlo.";
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    error = "";
    busy = true;
    try {
      if (step === "password") {
        const r = await cms.api.signIn(login.trim(), password);
        if (r.twoFactor) {
          step = "code";
          return;
        }
      } else {
        await cms.api.verifyTotp(code);
      }
      await cms.signedIn();
    } catch (e) {
      error = step === "code" ? "Ese código no vale. Usa el que muestra ahora tu app." : why(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="screen" class:overlay role={overlay ? "dialog" : undefined} aria-modal={overlay ? "true" : undefined} aria-labelledby="login-title">
  <form class="card" onsubmit={submit} novalidate>
    <Logo size={40} />
    <div>
      <h1 id="login-title">{overlay ? "Tu sesión ha caducado" : "Entra a la redacción"}</h1>
      <p class="c-dim lead">
        {overlay ? "Vuelve a entrar: lo que estabas escribiendo sigue aquí." : "Con tu cuenta de Kitsuden. Escribe para todas tus webs desde un sitio."}
      </p>
    </div>

    {#if error}
      <Alert variant="error">{error}</Alert>
    {/if}

    {#if step === "password"}
      <Field label="Correo o usuario" required>
        <Input bind:value={login} type="text" autocomplete="username" spellcheck="false" />
      </Field>
      <Field label="Contraseña" required>
        <PasswordInput bind:value={password} toggleLabel="Mostrar la contraseña" />
      </Field>
    {:else}
      <Field label="Código de tu app de verificación" hint="Seis cifras, cambia cada 30 segundos.">
        <InputOTP bind:value={code} length={6} autocomplete="one-time-code" label="Código de verificación" />
      </Field>
    {/if}

    <Button type="submit" size="lg" loading={busy} disabled={busy || (step === "password" ? !login || !password : code.length < 6)}>
      {step === "password" ? "Entrar" : "Comprobar código"}
    </Button>

    {#if demo}
      <p class="demo c-muted">Modo demostración: no hay ningún Kitsuden conectado. Cualquier usuario y contraseña entran, y lo que escribas se guarda solo en este navegador.</p>
    {/if}
  </form>
</div>

<style>
  .screen {
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: 1.5rem;
    background:
      radial-gradient(60rem 40rem at 15% 0%, rgb(144 69 228 / 0.18), transparent 60%),
      radial-gradient(50rem 36rem at 100% 100%, rgb(61 193 234 / 0.14), transparent 60%),
      rgb(var(--ta-bg));
  }
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 80;
    background-color: rgb(var(--ta-bg) / 0.86);
    backdrop-filter: blur(10px);
  }
  .card {
    width: min(26rem, 100%);
    display: grid;
    gap: 1.125rem;
    padding: 2rem;
    border-radius: 1.25rem;
    border: 1px solid rgb(var(--ta-border));
    background: rgb(var(--ta-surface) / 0.78);
    backdrop-filter: blur(18px) saturate(1.2);
    box-shadow: 0 30px 80px -40px rgb(0 0 0 / 0.7);
  }
  h1 {
    margin: 0;
    font-size: 1.625rem;
    line-height: 1.15;
  }
  .lead {
    margin: 0.375rem 0 0;
    line-height: 1.5;
  }
  .demo {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.5;
  }
</style>
