// Next's own 404 turns black on a dark-mode computer; the site is light everywhere.
export default function NotFound() {
  return (
    <main style={{ font: "16px system-ui, sans-serif", color: "#17141d", textAlign: "center", padding: "40vh 16px" }}>
      <p>This page could not be found.</p>
      <a href="/" style={{ color: "#c70d36" }}>AskFirst home</a>
    </main>
  );
}
