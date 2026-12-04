import { entrarNoSistema } from "./auth.js";

const formLogin = document.getElementById("formLogin");
const feedback = document.getElementById("loginFeedback");

formLogin?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("loginEmail").value.trim();
  const senha = document.getElementById("loginSenha").value;

  if (feedback) {
    feedback.style.color = "#94a3b8";
    feedback.textContent = "Entrando...";
  }

  try {
    const conta = await entrarNoSistema(email, senha);
    window.location.href = conta.role === "admin" ? "admin.html" : "usuario.html";
  } catch (erro) {
    if (feedback) {
      feedback.style.color = "#f59e0b";
      feedback.textContent = "Falha no login: " + erro.message;
    } else {
      alert("Falha no login: " + erro.message);
    }
  }
});