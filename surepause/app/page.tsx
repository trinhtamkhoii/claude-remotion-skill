import Checker from "./Checker";
import SignupForm from "./SignupForm";

export default function Home() {
  return (
    <main className="wrap">
      <header className="top">
        <a className="logo" href="/">
          Sure<span>Pause</span>
        </a>
        <a href="#family">For families</a>
      </header>

      <section className="hero">
        <h1>Is it a scam? Pause and check first.</h1>
        <p className="lead">
          Got a strange text, email, phone call or online deal? Tell us about it and get a clear answer in plain
          words. Free and simple.
        </p>
      </section>

      <Checker />

      <section className="block">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <strong>1. Show us</strong>
            Paste the message, take a photo of the screen, or just say what happened.
          </li>
          <li>
            <strong>2. We check it</strong>
            We look for the tricks scammers use and search for reports about that company or website.
          </li>
          <li>
            <strong>3. You get a clear answer</strong>
            Scam, be careful, or looks OK, plus exactly what to do next. We can read it out loud too.
          </li>
        </ol>
      </section>

      <section className="block" id="family">
        <div className="card family">
          <h2>Protect Mum and Dad</h2>
          <p>
            Scammers stole a record $15.9 billion from Americans in 2025 (FTC), and people over 60 are targeted the
            most. We're building a phone app with one big button that checks what your parent is looking at, and
            warns you if something's wrong.
          </p>
          <p>
            <strong>Join the early list</strong> and we'll let you know when it's ready.
          </p>
          <SignupForm source="family" />
        </div>
      </section>

      <section className="block">
        <h2>Questions</h2>
        <details>
          <summary>Is it free?</summary>
          <p>Yes. The checker is free while we're testing it.</p>
        </details>
        <details>
          <summary>Do you keep what I send?</summary>
          <p>
            No. We don't save your messages or pictures. We only count how many checks are done. Please don't send
            passwords, card numbers or bank codes. You never need to.
          </p>
        </details>
        <details>
          <summary>Is it always right?</summary>
          <p>
            No checker is perfect. If you're unsure, don't pay and don't share details. Call the company using the
            number on your card or their official website, never the number in the message.
          </p>
        </details>
        <details>
          <summary>I already sent money. What do I do?</summary>
          <p>
            Call your bank or card company right away using the number on the back of your card. Tell a family member.
            In the US you can also report it at reportfraud.ftc.gov.
          </p>
        </details>
      </section>

      <footer>
        SurePause gives general guidance using AI and may make mistakes. It is not a bank, the police, or a lawyer. In an
        emergency, call your local emergency number.
      </footer>
    </main>
  );
}
