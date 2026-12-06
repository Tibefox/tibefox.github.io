const english = document.documentElement.lang === "en";
const notice = document.querySelector(".copy-notice");
for (const button of document.querySelectorAll(".contact-copy")) {
  const target = document.getElementById(button.dataset.target);
  let reset;
  button.hidden = false;
  button.addEventListener("click", async () => {
    notice.textContent = "";
    try {
      await navigator.clipboard.writeText(target.textContent);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(target);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      if (!document.execCommand("copy")) {
        notice.textContent = english ? "Text selected. Use your system’s copy command." : "已选中，请使用系统复制功能。";
        notice.classList.add("copy-error");
        return;
      }
    }
    notice.classList.remove("copy-error");
    const email = button.dataset.target === "profile-email";
    notice.textContent = english ? (email ? "Email address copied" : "WeChat ID copied") : (email ? "邮箱已复制" : "微信号已复制");
    button.classList.add("copied");
    clearTimeout(reset);
    reset = setTimeout(() => button.classList.remove("copied"), 1600);
  });
}
