# 🎮 Telegram Truth or Dare Bot

A fully-featured **Truth or Dare** Telegram bot designed for group chats, with advanced game management, admin controls, timers, stats, and persistent storage.

Built with **Node.js** using `node-telegram-bot-api`.

---

## ✨ Features

- 🎮 Multiplayer Truth or Dare game (2–10 players)
- 👑 Game owner & admin controls
- 🔞 18+ mode & normal mode
- 💭 Truth / 🔥 Dare / ⚖️ Balanced question modes
- ⏱ Configurable turn timer (3 / 5 / 7 minutes)
- 📊 Live stats & final scoreboard
- 👥 Player management (join, leave, kick, transfer ownership)
- 🧠 Question history (view previous question)
- 🚫 Anti-spam protection
- 💾 Persistent game state (JSON storage)
- 🧩 Inline keyboards (no text spam)
- 📂 Custom questions via `questions.json`
- 📝 File-based logger (`bot.log`)
- ⚡ Inline mode support

---

## 🧱 Tech Stack

- Node.js
- node-telegram-bot-api
- JSON-based local storage

---

## 📁 Project Structure

.
├── index.js
├── questions.json
├── data/
│   └── games.json
├── bot.log
└── README.md

---

## 🚀 Installation

git clone https://github.com/m1chtv/mich-JudgeGame.git  
cd mich-JudgeGame  
npm install

---

## 🔐 Configuration

change bot token

---

## ▶️ Run

node index.js

---

## 🕹 Commands

/judge – Start game  
/players – Show players  
/clean – Delete game  

Admin only:  
/kick username  
/add username  
/transfer username  

---

## 📜 License

GNU General Public License v3.0
