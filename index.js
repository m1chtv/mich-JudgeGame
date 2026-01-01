const TelegramBot = require("node-telegram-bot-api");
const fs = require("node:fs");
const path = require("path");

const TOKEN =
  process.env.TELEGRAM_BOT_TOKEN ||
  "8316616296:AAG5aEPsZQqyEhcWCfz-jEKH8VPslcrP54s";
const bot = new TelegramBot(TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10,
    },
  },
});

/* ================== LOGGER ================== */
const log = (message) => {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] ${message}\n`;
  console.log(logMessage);

  fs.appendFileSync("./bot.log", logMessage, "utf8");
};

/* ================== STORAGE ================== */
const DB_PATH = "./data";
const DB_FILE = path.join(DB_PATH, "games.json");

if (!fs.existsSync(DB_PATH)) {
  fs.mkdirSync(DB_PATH, { recursive: true });
}

const DEFAULT_QUESTIONS = {
  truth: [
    "Err",
  ],
  dare: [
    "Err",
  ],
  truth18: [
    "Err",
  ],
  dare18: [
    "Err",
  ],
};

let QUESTIONS = DEFAULT_QUESTIONS;
try {
  const questionsData = fs.readFileSync("./questions.json", "utf8");
  QUESTIONS = JSON.parse(questionsData);
  //   log("Questions loaded from file");
} catch (error) {
  log(`Using default questions: ${error.message}`);
}

const activeTimers = new Map();

const loadGames = () => {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, "utf8");
      return JSON.parse(data);
    }
  } catch (error) {
    log(`Error loading games: ${error.message}`);
  }
  return {};
};

let games = loadGames();

const prepareGameForStorage = (game) => {
  if (!game) return game;

  const gameCopy = { ...game };

  delete gameCopy.timerId;
  delete gameCopy.lastMessageId;

  return gameCopy;
};

const saveGames = () => {
  try {
    const gamesToSave = {};
    for (const [chatId, game] of Object.entries(games)) {
      gamesToSave[chatId] = prepareGameForStorage(game);
    }

    fs.writeFileSync(DB_FILE, JSON.stringify(gamesToSave, null, 2));
  } catch (error) {
    log(`Error saving games: ${error.message}`);
  }
};

/* ================== ANTI SPAM ================== */
const cooldown = new Map();
const COOLDOWN = 1500;

const isSpam = (id) => {
  const now = Date.now();
  if (cooldown.has(id) && now - cooldown.get(id) < COOLDOWN) return true;
  cooldown.set(id, now);
  return false;
};

/* ================== KEYBOARDS ================== */
const getModeKeyboard = () => ({
  inline_keyboard: [
    [
      { text: "👶 معمولی", callback_data: "mode_normal" },
      { text: "🔞 18+", callback_data: "mode_18" },
    ],
  ],
});

const getLobbyKeyboard = (game) => {
  const buttons = [
    [{ text: "🎮 شرکت در بازی", callback_data: "join" }],
    [{ text: "🚪 خروج از بازی", callback_data: "leave" }],
  ];

  if (game.players.length >= 2) {
    buttons.push([{ text: "▶️ شروع بازی", callback_data: "start" }]);
  }

  buttons.push([
    { text: "📊 آمار بازی", callback_data: "stats" },
    { text: "👥 نمایش بازیکنان", callback_data: "show_players" },
  ]);

  if (game.owner === game.currentUser) {
    buttons.push([{ text: "⚙️ تنظیمات", callback_data: "settings" }]);
  }

  return { inline_keyboard: buttons };
};

const getGameKeyboard = (game) => ({
  inline_keyboard: [
    [{ text: "✅ جواب دادم", callback_data: "answered" }],
    [
      { text: "⏭ رد کردن نوبت", callback_data: "skip" },
      { text: "📊 آمار", callback_data: "stats" },
    ],
    [
      { text: "👁 مشاهده قبلی", callback_data: "view_previous" },
      { text: "👥 بازیکنان", callback_data: "show_players" },
    ],
    [{ text: "❌ پایان بازی", callback_data: "end" }],
  ],
});

const getSettingsKeyboard = (game) => ({
  inline_keyboard: [
    [
      {
        text: game.is18Plus ? "🔞 18+ فعال" : "👶 معمولی فعال",
        callback_data: "toggle_mode",
      },
    ],
    [
      { text: "💭 حقیقت بیشتر", callback_data: "mode_truth" },
      { text: "🔥 جرأت بیشتر", callback_data: "mode_dare" },
      { text: "⚖️ متعادل", callback_data: "mode_balanced" },
    ],
    [
      { text: "⏱ ۳ دقیقه", callback_data: "timer_3" },
      { text: "⏱ ۵ دقیقه", callback_data: "timer_5" },
      { text: "⏱ ۷ دقیقه", callback_data: "timer_7" },
    ],
    [{ text: "🔙 بازگشت به بازی", callback_data: "back_to_game" }],
  ],
});

/* ================== INLINE COMMAND ================== */
bot.on("inline_query", async (query) => {
  console.log("INLINE QUERY RECEIVED", query.query);

  const results = [{
    type: "article",
    id: "test_inline",
    title: "✅ INLINE OK",
    input_message_content: {
      message_text: "Inline working"
    }
  }];

  await bot.answerInlineQuery(query.id, results, {
    cache_time: 0
  });
});

bot.deleteWebHook();


/* ================== START COMMAND ================== */
bot.onText(/\/judge/, (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  //   log(`Start command from ${userId} in chat ${chatId}`);

  if (games[chatId]) {
    const existingGame = games[chatId];

    if (existingGame.started) {
      return bot.sendMessage(
        chatId,
        `❌ *یک بازی در حال اجرا در این گروه وجود دارد!*\n\n` +
          `🎮 بازی فعلی:\n` +
          `👤 مدیر: ${
            existingGame.players.find((p) => p.id === existingGame.owner)?.name
          }\n` +
          `👥 بازیکنان: ${existingGame.players.length} نفر\n` +
          `⏱ شروع: ${new Date(existingGame.startTime).toLocaleTimeString(
            "fa-IR"
          )}\n\n` +
          `برای پیوستن به بازی از دکمه‌های زیر استفاده کنید:`,
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🎮 پیوستن به بازی", callback_data: "join_existing" }],
              [{ text: "📊 مشاهده آمار", callback_data: "stats" }],
              [{ text: "👥 نمایش بازیکنان", callback_data: "show_players" }],
            ],
          },
        }
      );
    } else {
      return bot.sendMessage(
        chatId,
        `⚠️ *یک بازی آماده در این گروه وجود دارد!*\n\n` +
          `🎮 بازی آماده:\n` +
          `👤 مدیر: ${
            existingGame.players.find((p) => p.id === existingGame.owner)?.name
          }\n` +
          `👥 بازیکنان: ${existingGame.players.length} نفر\n` +
          `🎯 حالت: ${existingGame.is18Plus ? "18+ 🔞" : "معمولی 👶"}\n\n` +
          `برای پیوستن به بازی از دکمه‌های زیر استفاده کنید:`,
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🎮 پیوستن به بازی", callback_data: "join_existing" }],
              [{ text: "▶️ شروع بازی", callback_data: "start" }],
              [{ text: "👥 نمایش بازیکنان", callback_data: "show_players" }],
              [{ text: "🗑️ حذف بازی", callback_data: "delete_existing" }],
            ],
          },
        }
      );
    }
  }

  games[chatId] = {
    chatId: chatId,
    owner: userId,
    started: false,
    is18Plus: false,
    players: [],
    turnIndex: 0,
    lastActivity: Date.now(),
    truthRatio: 50,
    timerDuration: 5,
    chatType: msg.chat.type,
    createdAt: new Date().toISOString(),
    previousQuestions: [],
    forceQuestionType: "random", // random, truth, dare
    currentUser: userId,
  };

  games[chatId].players.push({
    id: userId,
    name: msg.from.first_name,
    username: msg.from.username || "",
    turns: 0,
    score: 0,
    joinedAt: new Date().toISOString(),
  });

  saveGames();

  bot.sendMessage(
    chatId,
    `🎮 *جرأت یا حقیقت*\n\n👤 مدیر: ${msg.from.first_name}\n\nلطفاً نوع بازی را انتخاب کنید:`,
    {
      parse_mode: "Markdown",
      reply_markup: getModeKeyboard(),
    }
  );
});

/* ================== ADMIN COMMANDS ================== */

bot.onText(/\/kick (.+)/, (msg, match) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const targetUsername = match[1].trim().replace("@", "");

  //   log(`Kick command from ${userId} for ${targetUsername} in chat ${chatId}`);

  if (!games[chatId]) {
    return bot.sendMessage(chatId, "❌ هیچ بازی فعالی در این چت وجود ندارد!");
  }

  const game = games[chatId];

  if (userId !== game.owner) {
    return bot.sendMessage(
      chatId,
      "❌ فقط مدیر بازی می‌تواند بازیکنان را اخراج کند!"
    );
  }

  const targetPlayer = game.players.find(
    (player) =>
      player.username.toLowerCase() === targetUsername.toLowerCase() ||
      player.name.toLowerCase().includes(targetUsername.toLowerCase())
  );

  if (!targetPlayer) {
    return bot.sendMessage(
      chatId,
      `❌ بازیکن "${targetUsername}" در بازی یافت نشد!`
    );
  }

  if (targetPlayer.id === game.owner) {
    return bot.sendMessage(chatId, "❌ نمی‌توان مدیر بازی را اخراج کرد!");
  }

  const playerName = targetPlayer.name;
  const playerIndex = game.players.findIndex((p) => p.id === targetPlayer.id);

  game.players.splice(playerIndex, 1);

  if (game.started && game.turnIndex >= playerIndex) {
    if (game.turnIndex === playerIndex) {
      if (activeTimers.has(chatId)) {
        clearTimeout(activeTimers.get(chatId));
        activeTimers.delete(chatId);
      }

      game.turnIndex = game.turnIndex % game.players.length;

      if (game.players.length === 1) {
        bot.sendMessage(
          chatId,
          "🎮 تنها یک بازیکن باقی مانده است! بازی پایان یافت."
        );
        delete games[chatId];
        saveGames();
        return;
      }

      sendTurn(chatId, game);
    } else if (game.turnIndex > playerIndex) {
      game.turnIndex--;
    }
  }

  if (!game.started && game.players.length < 2) {
    bot.sendMessage(
      chatId,
      `❌ ${playerName} اخراج شد. تعداد بازیکنان کمتر از 2 شد، بازی لغو گردید.`
    );
    delete games[chatId];
    saveGames();
    return;
  }

  if (game.mainMessageId) {
    if (game.started) {
      const message =
        `🎮 *بازی در جریان است*\n\n` +
        `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
        `👥 بازیکنان: ${game.players.length} نفر\n` +
        `🎯 حالت: ${game.is18Plus ? "18+ 🔞" : "معمولی 👶"}\n\n` +
        `✅ ${playerName} از بازی اخراج شد!`;

      bot.editMessageText(message, {
        chat_id: chatId,
        message_id: game.mainMessageId,
        parse_mode: "Markdown",
        reply_markup: getGameKeyboard(game),
      });
    } else {
      let playerList = "👥 *لیست بازیکنان:*\n";
      game.players.forEach((player, index) => {
        playerList += `${index + 1}. ${player.name}\n`;
      });

      const message =
        `🎮 *جرأت یا حقیقت ${game.is18Plus ? "(18+) 🔞" : "(معمولی) 👶"}*\n\n` +
        `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
        `👥 تعداد بازیکنان: ${game.players.length} نفر\n\n` +
        playerList +
        `\n✅ ${playerName} از بازی اخراج شد!`;

      bot.editMessageText(message, {
        chat_id: chatId,
        message_id: game.mainMessageId,
        parse_mode: "Markdown",
        reply_markup: getLobbyKeyboard(game),
      });
    }
  }

  bot.sendMessage(chatId, `🚫 ${playerName} توسط مدیر از بازی اخراج شد!`);

  saveGames();
});

bot.onText(/\/add (.+)/, (msg, match) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const targetUsername = match[1].trim().replace("@", "");

  //   log(`Add command from ${userId} for ${targetUsername} in chat ${chatId}`);

  if (!games[chatId]) {
    return bot.sendMessage(
      chatId,
      "❌ هیچ بازی فعالی در این چت وجود ندارد!\nلطفاً ابتدا با /judge بازی ایجاد کنید."
    );
  }

  const game = games[chatId];

  if (userId !== game.owner) {
    return bot.sendMessage(
      chatId,
      "❌ فقط مدیر بازی می‌تواند بازیکنان را اضافه کند!"
    );
  }

  if (game.started) {
    return bot.sendMessage(
      chatId,
      "❌ بازی شروع شده است! نمی‌توان بازیکن جدید اضافه کرد."
    );
  }

  if (game.players.length >= 10) {
    return bot.sendMessage(
      chatId,
      "❌ حد نصاب بازیکنان تکمیل است! (حداکثر 10 نفر)"
    );
  }

  bot
    .getChatAdministrators(chatId)
    .then((admins) => {
      const targetUser = admins.find(
        (admin) =>
          admin.user.username &&
          admin.user.username.toLowerCase() === targetUsername.toLowerCase()
      );

      if (!targetUser) {
        return bot
          .getChatMember(chatId, `@${targetUsername}`)
          .then((member) => {
            processUserAddition(member.user, chatId, game, targetUsername);
          })
          .catch((err) => {
            bot.sendMessage(
              chatId,
              `❌ کاربر "${targetUsername}" در این گروه یافت نشد!\n⚠️ اطمینان حاصل کنید که کاربر در گروه عضو است و یوزرنیم دارد.`
            );
          });
      }

      processUserAddition(targetUser.user, chatId, game, targetUsername);
    })
    .catch((err) => {
      bot.sendMessage(
        chatId,
        "❌ خطا در دریافت اطلاعات گروه. مطمئن شوید ربات ادمین است."
      );
    });

  async function processUserAddition(userData, chatId, game, targetUsername) {
    if (game.players.some((p) => p.id === userData.id)) {
      return bot.sendMessage(
        chatId,
        `❌ کاربر ${userData.first_name} قبلاً در بازی است!`
      );
    }

    game.players.push({
      id: userData.id,
      name: userData.first_name,
      username: userData.username || "",
      turns: 0,
      score: 0,
      joinedAt: new Date().toISOString(),
    });

    try {
      bot
        .sendMessage(
          userData.id,
          `🎮 شما توسط ${msg.from.first_name} به بازی "جرأت یا حقیقت" در گروه ${
            msg.chat.title || "این گروه"
          } دعوت شدید!\n\n` +
            `برای ورود به بازی روی لینک زیر کلیک کنید:\n` +
            `https://t.me/${(await bot.getMe()).username}?start=join_${chatId}`
        )
        .catch((err) => {
          return false;
          //   log(`Cannot send message to user ${userData.id}: ${err.message}`);
        });
    } catch (err) {
      return false;
      //   log(`Error inviting user: ${err.message}`);
    }

    if (game.mainMessageId) {
      let playerList = "👥 *لیست بازیکنان:*\n";
      game.players.forEach((player, index) => {
        playerList += `${index + 1}. ${player.name}\n`;
      });

      const message =
        `🎮 *جرأت یا حقیقت ${game.is18Plus ? "(18+) 🔞" : "(معمولی) 👶"}*\n\n` +
        `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
        `👥 تعداد بازیکنان: ${game.players.length} نفر\n\n` +
        playerList +
        `\n✅ ${userData.first_name} به بازی اضافه شد!`;

      bot.editMessageText(message, {
        chat_id: chatId,
        message_id: game.mainMessageId,
        parse_mode: "Markdown",
        reply_markup: getLobbyKeyboard(game),
      });
    }

    bot.sendMessage(
      chatId,
      `✅ ${userData.first_name} (@${
        userData.username || "بدون یوزرنیم"
      }) توسط مدیر به بازی اضافه شد!\n\n` +
        `🎮 بازیکنان: ${game.players.length} نفر\n` +
        `▶️ برای شروع بازی نیاز به حداقل ${
          2 - game.players.length
        } بازیکن دیگر دارید.`
    );

    saveGames();
  }
});

bot.onText(/\/players/, (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  //   log(`Players list command from ${userId} in chat ${chatId}`);

  if (!games[chatId]) {
    return bot.sendMessage(chatId, "❌ هیچ بازی فعالی در این چت وجود ندارد!");
  }

  const game = games[chatId];

  let playersMessage = "👥 *لیست بازیکنان:*\n\n";

  game.players.forEach((player, index) => {
    const isOwner = player.id === game.owner ? " 👑" : "";
    const isYou = player.id === userId ? " (شما)" : "";
    playersMessage += `${index + 1}. ${player.name}${isYou}${isOwner}\n`;

    if (player.username) {
      playersMessage += `   @${player.username}\n`;
    }

    if (game.started) {
      playersMessage += `   🎯 ${player.turns} نوبت | ⭐ ${
        player.score || 0
      } امتیاز\n`;
    }

    playersMessage += "\n";
  });

  playersMessage += `📊 مجموع: ${game.players.length} بازیکن`;
  playersMessage += game.started
    ? ` | 🎮 بازی در جریان`
    : ` | ⏳ در انتظار شروع`;

  bot.sendMessage(chatId, playersMessage, { parse_mode: "Markdown" });
});

bot.onText(/\/clean/, (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  //   log(`Clean command from ${userId} in chat ${chatId}`);

  if (!games[chatId]) {
    return bot.sendMessage(chatId, "❌ هیچ بازی فعالی در این چت وجود ندارد!");
  }

  const game = games[chatId];

  if (userId !== game.owner) {
    return bot.sendMessage(
      chatId,
      "❌ فقط مدیر بازی می‌تواند بازی را پاک کند!"
    );
  }

  if (activeTimers.has(chatId)) {
    clearTimeout(activeTimers.get(chatId));
    activeTimers.delete(chatId);
  }

  const playerCount = game.players.length;
  delete games[chatId];
  saveGames();

  bot.sendMessage(
    chatId,
    `🗑️ بازی با ${playerCount} بازیکن توسط مدیر پاک شد!\nبرای شروع بازی جدید از /judge استفاده کنید.`
  );
});

bot.onText(/\/help/, (msg) => {
  const helpMessage = `
🛠️ *دستورات مدیریتی بازی*

/judge - شروع بازی

/kick [یوزرنیم] - اخراج بازیکن از بازی
✅ مثال: /kick mich

/add [یوزرنیم] - اضافه کردن بازیکن به بازی
✅ مثال: /add mich

/players - نمایش لیست کامل بازیکنان

/clean - پاک کردن کامل بازی فعلی

/transfer [یوزرنیم] - انتقال مدیریت به بازیکن دیگر
✅ مثال: /transfer mich

📌 *نکات:*
• فقط مدیر بازی می‌تواند از این دستورات استفاده کند
• برای اخراج یا اضافه کردن، کاربر باید در گروه باشد
• حداکثر 10 بازیکن می‌توانند در بازی شرکت کنند
    `;

  bot.sendMessage(msg.chat.id, helpMessage, { parse_mode: "Markdown" });
});

bot.onText(/\/transfer (.+)/, (msg, match) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const targetUsername = match[1].trim().replace("@", "");

  //   log(`Transfer command from ${userId} to ${targetUsername} in chat ${chatId}`);

  if (!games[chatId]) {
    return bot.sendMessage(chatId, "❌ هیچ بازی فعالی در این چت وجود ندارد!");
  }

  const game = games[chatId];

  if (userId !== game.owner) {
    return bot.sendMessage(
      chatId,
      "❌ فقط مدیر فعلی بازی می‌تواند مدیریت را انتقال دهد!"
    );
  }

  const targetPlayer = game.players.find(
    (player) =>
      player.username.toLowerCase() === targetUsername.toLowerCase() ||
      player.name.toLowerCase().includes(targetUsername.toLowerCase())
  );

  if (!targetPlayer) {
    return bot.sendMessage(
      chatId,
      `❌ بازیکن "${targetUsername}" در بازی یافت نشد!`
    );
  }

  if (targetPlayer.id === userId) {
    return bot.sendMessage(chatId, "❌ شما در حال حاضر مدیر هستید!");
  }

  const oldOwner = game.players.find((p) => p.id === game.owner);
  game.owner = targetPlayer.id;

  bot.sendMessage(
    chatId,
    `👑 *انتقال مدیریت*\n\n` +
      `مدیریت بازی از ${oldOwner?.name} به ${targetPlayer.name} انتقال یافت.\n\n` +
      `${targetPlayer.name} اکنون می‌تواند بازی را مدیریت کند.`,
    { parse_mode: "Markdown" }
  );

  saveGames();
});

/* ================== CALLBACK QUERY HANDLER ================== */
bot.on("callback_query", (q) => {
  const chatId = q.message.chat.id;
  const userId = q.from.id;
  const messageId = q.message.message_id;

  //   log(`Callback from ${userId}: ${q.data} in chat ${chatId}`);

  switch (q.data) {
    case "join_existing":
      handleJoinExisting(q);
      return;

    case "delete_existing":
      handleDeleteExisting(q);
      return;
  }

  if (!games[chatId]) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ بازی وجود ندارد! لطفا /judge را بزنید",
      show_alert: true,
    });
  }

  const game = games[chatId];
  game.lastActivity = Date.now();
  game.currentUser = userId;

  if (isSpam(userId)) {
    return bot.answerCallbackQuery(q.id, {
      text: "⏳ لطفاً کمی صبر کنید...",
      show_alert: false,
    });
  }

  switch (q.data) {
    case "mode_normal":
    case "mode_18":
      handleModeSelection(q, game);
      break;

    case "join":
      handleJoin(q, game);
      break;

    case "leave":
      handleLeave(q, game);
      break;

    case "start":
      handleStart(q, game);
      break;

    case "answered":
      handleAnswered(q, game);
      break;

    case "skip":
      handleSkip(q, game);
      break;

    case "end":
      handleEnd(q, game);
      break;

    case "stats":
      handleStats(q, game);
      break;

    case "show_players":
      handleShowPlayers(q, game);
      break;

    case "settings":
      handleSettings(q, game);
      break;

    case "toggle_mode":
      handleToggleMode(q, game);
      break;

    case "mode_truth":
    case "mode_dare":
    case "mode_balanced":
      handleGameMode(q, game);
      break;

    case "timer_3":
    case "timer_5":
    case "timer_7":
      handleTimerChange(q, game);
      break;

    case "view_previous":
      handleViewPrevious(q, game);
      break;

    case "back_to_game":
      handleBackToGame(q, game);
      break;

    default:
      bot.answerCallbackQuery(q.id, {
        text: "دستور نامعتبر",
        show_alert: false,
      });
  }

  saveGames();
});

/* ================== HANDLER FUNCTIONS ================== */
function handleJoinExisting(q) {
  const chatId = q.message.chat.id;
  const userId = q.from.id;
  const userName = q.from.first_name;

  if (!games[chatId]) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ بازی موجود نیست!",
      show_alert: true,
    });
  }

  const game = games[chatId];

  if (game.started) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ بازی شروع شده است! نمی‌توانید وارد شوید.",
      show_alert: true,
    });
  }

  if (game.players.length >= 10) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ حد نصاب بازیکنان تکمیل است!",
      show_alert: true,
    });
  }

  if (game.players.some((p) => p.id === userId)) {
    return bot.answerCallbackQuery(q.id, {
      text: "⚠️ شما قبلاً در بازی هستید!",
      show_alert: false,
    });
  }

  game.players.push({
    id: userId,
    name: userName,
    username: q.from.username || "",
    turns: 0,
    score: 0,
    joinedAt: new Date().toISOString(),
  });

  let playerList = "👥 *لیست بازیکنان:*\n";
  game.players.forEach((player, index) => {
    playerList += `${index + 1}. ${player.name}\n`;
  });

  const message =
    `🎮 *جرأت یا حقیقت ${game.is18Plus ? "(18+) 🔞" : "(معمولی) 👶"}*\n\n` +
    `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
    `👥 تعداد بازیکنان: ${game.players.length} نفر\n\n` +
    playerList +
    `\n✅ ${userName} به بازی پیوست!`;

  if (game.mainMessageId) {
    bot.editMessageText(message, {
      chat_id: chatId,
      message_id: game.mainMessageId,
      parse_mode: "Markdown",
      reply_markup: getLobbyKeyboard(game),
    });
  } else {
    bot.editMessageText(message, {
      chat_id: chatId,
      message_id: q.message.message_id,
      parse_mode: "Markdown",
      reply_markup: getLobbyKeyboard(game),
    });
  }

  bot.answerCallbackQuery(q.id, {
    text: `✅ ${userName} به بازی پیوست`,
  });

  saveGames();
}

function handleDeleteExisting(q) {
  const chatId = q.message.chat.id;
  const userId = q.from.id;

  if (!games[chatId]) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ بازی موجود نیست!",
      show_alert: true,
    });
  }

  const game = games[chatId];

  if (userId !== game.owner) {
    bot
      .getChatMember(chatId, userId)
      .then((member) => {
        if (member.status !== "administrator" && member.status !== "creator") {
          return bot.answerCallbackQuery(q.id, {
            text: "❌ فقط مدیر بازی یا ادمین گروه می‌تواند بازی را حذف کند!",
            show_alert: true,
          });
        }
        deleteGame();
      })
      .catch((err) => {
        return bot.answerCallbackQuery(q.id, {
          text: "❌ خطا در بررسی دسترسی!",
          show_alert: true,
        });
      });
  } else {
    deleteGame();
  }

  function deleteGame() {
    if (activeTimers.has(chatId)) {
      clearTimeout(activeTimers.get(chatId));
      activeTimers.delete(chatId);
    }

    const playerCount = game.players.length;
    const ownerName = game.players.find((p) => p.id === game.owner)?.name;

    delete games[chatId];
    saveGames();

    bot.editMessageText(
      `🗑️ بازی با ${playerCount} بازیکن (مدیر: ${ownerName}) حذف شد!\n\nبرای شروع بازی جدید از /judge استفاده کنید.`,
      {
        chat_id: chatId,
        message_id: q.message.message_id,
        parse_mode: "Markdown",
      }
    );

    bot.answerCallbackQuery(q.id, {
      text: "✅ بازی حذف شد",
    });
  }
}

function handleModeSelection(q, game) {
  const chatId = q.message.chat.id;
  const is18 = q.data === "mode_18";

  game.is18Plus = is18;

  let playerList = "👥 *لیست بازیکنان:*\n";
  game.players.forEach((player, index) => {
    playerList += `${index + 1}. ${player.name}\n`;
  });

  const message =
    `🎮 *جرأت یا حقیقت ${is18 ? "(18+) 🔞" : "(معمولی) 👶"}*\n\n` +
    `👤 مدیر: ${q.from.first_name}\n` +
    `👥 تعداد بازیکنان: ${game.players.length} نفر\n\n` +
    playerList +
    `\nبرای شروع بازی حداقل ۲ بازیکن نیاز است.`;

  bot.editMessageText(message, {
    chat_id: chatId,
    message_id: q.message.message_id,
    parse_mode: "Markdown",
    reply_markup: getLobbyKeyboard(game),
  });

  bot.answerCallbackQuery(q.id, {
    text: `✅ حالت ${is18 ? "18+" : "معمولی"} انتخاب شد`,
  });
}

function handleJoin(q, game) {
  const userId = q.from.id;
  const userName = q.from.first_name;
  const chatId = q.message.chat.id;

  if (game.started) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ بازی شروع شده است!",
      show_alert: true,
    });
  }

  if (game.players.length >= 10) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ حد نصاب بازیکنان تکمیل است!",
      show_alert: true,
    });
  }

  if (game.players.some((p) => p.id === userId)) {
    return bot.answerCallbackQuery(q.id, {
      text: "⚠️ شما قبلاً وارد بازی شده‌اید!",
      show_alert: false,
    });
  }

  game.players.push({
    id: userId,
    name: userName,
    username: q.from.username || "",
    turns: 0,
    score: 0,
    joinedAt: new Date().toISOString(),
  });

  let playerList = "👥 *لیست بازیکنان:*\n";
  game.players.forEach((player, index) => {
    playerList += `${index + 1}. ${player.name}\n`;
  });

  const message =
    `🎮 *جرأت یا حقیقت ${game.is18Plus ? "(18+) 🔞" : "(معمولی) 👶"}*\n\n` +
    `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
    `👥 تعداد بازیکنان: ${game.players.length} نفر\n\n` +
    playerList +
    `\nبرای شروع بازی حداقل ۲ بازیکنان شرکت کرده‌اند.`;

  bot.editMessageText(message, {
    chat_id: chatId,
    message_id: q.message.message_id,
    parse_mode: "Markdown",
    reply_markup: getLobbyKeyboard(game),
  });

  bot.answerCallbackQuery(q.id, {
    text: `✅ ${userName} وارد بازی شد`,
  });
}

function handleLeave(q, game) {
  const userId = q.from.id;
  const chatId = q.message.chat.id;

  if (game.started) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ بازی شروع شده است! نمی‌توانید خارج شوید",
      show_alert: true,
    });
  }

  const playerIndex = game.players.findIndex((p) => p.id === userId);

  if (playerIndex === -1) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ شما در بازی نیستید!",
      show_alert: false,
    });
  }

  const playerName = game.players[playerIndex].name;
  game.players.splice(playerIndex, 1);

  if (userId === game.owner && game.players.length > 0) {
    game.owner = game.players[0].id;
  }

  if (game.players.length === 0) {
    delete games[chatId];
    bot.editMessageText("❌ همه بازیکنان خارج شدند. بازی لغو شد.", {
      chat_id: chatId,
      message_id: q.message.message_id,
      parse_mode: "Markdown",
    });
    return bot.answerCallbackQuery(q.id, {
      text: "✅ از بازی خارج شدید",
    });
  }

  let playerList = "👥 *لیست بازیکنان:*\n";
  game.players.forEach((player, index) => {
    playerList += `${index + 1}. ${player.name}\n`;
  });

  const message =
    `🎮 *جرأت یا حقیقت ${game.is18Plus ? "(18+) 🔞" : "(معمولی) 👶"}*\n\n` +
    `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
    `👥 تعداد بازیکنان: ${game.players.length} نفر\n\n` +
    playerList +
    `\nبرای شروع بازی حداقل ۲ بازیکن نیاز است.`;

  bot.editMessageText(message, {
    chat_id: chatId,
    message_id: q.message.message_id,
    parse_mode: "Markdown",
    reply_markup: getLobbyKeyboard(game),
  });

  bot.answerCallbackQuery(q.id, {
    text: `✅ ${playerName} از بازی خارج شد`,
  });
}

function handleStart(q, game) {
  const userId = q.from.id;
  const chatId = q.message.chat.id;

  if (userId !== game.owner) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ فقط مدیر بازی می‌تواند شروع کند!",
      show_alert: true,
    });
  }

  if (game.players.length < 2) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ حداقل ۲ بازیکن نیاز است!",
      show_alert: true,
    });
  }

  game.started = true;
  game.turnIndex = 0;
  game.startTime = new Date().toISOString();

  const message =
    `🎮 *بازی شروع شد!*\n\n` +
    `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
    `👥 بازیکنان: ${game.players.length} نفر\n` +
    `🎯 حالت: ${game.is18Plus ? "18+ 🔞" : "معمولی 👶"}\n` +
    `⚙️ تنظیمات: قابل تغییر توسط مدیر\n\n` +
    `برای تغییر تنظیمات از دکمه ⚙️ استفاده کنید.`;

  if (game.mainMessageId) {
    bot.editMessageText(message, {
      chat_id: chatId,
      message_id: game.mainMessageId,
      parse_mode: "Markdown",
      reply_markup: getGameKeyboard(game),
    });
  }

  sendTurn(chatId, game);

  bot.answerCallbackQuery(q.id, {
    text: "✅ بازی شروع شد!",
  });
}

function handleAnswered(q, game) {
  const userId = q.from.id;
  const chatId = q.message.chat.id;

  if (!game.started) return;

  const currentPlayer = game.players[game.turnIndex];

  if (currentPlayer.id !== userId) {
    return bot.answerCallbackQuery(q.id, {
      text: "⏳ این نوبت شما نیست!",
      show_alert: false,
    });
  }

  if (activeTimers.has(chatId)) {
    clearTimeout(activeTimers.get(chatId));
    activeTimers.delete(chatId);
  }

  currentPlayer.turns++;
  currentPlayer.score = (currentPlayer.score || 0) + 10;

  bot.answerCallbackQuery(q.id, {
    text: "✅ پاسخ شما ثبت شد!",
  });

  nextTurn(chatId, game);
}

function handleSkip(q, game) {
  const userId = q.from.id;
  const chatId = q.message.chat.id;

  if (userId !== game.owner) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ فقط مدیر بازی می‌تواند رد کند!",
      show_alert: true,
    });
  }

  if (activeTimers.has(chatId)) {
    clearTimeout(activeTimers.get(chatId));
    activeTimers.delete(chatId);
  }

  bot.answerCallbackQuery(q.id, {
    text: "⏭ نوبت رد شد",
  });

  nextTurn(chatId, game);
}

function handleEnd(q, game) {
  const userId = q.from.id;
  const chatId = q.message.chat.id;

  if (userId !== game.owner) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ فقط مدیر بازی می‌تواند پایان دهد!",
      show_alert: true,
    });
  }

  if (activeTimers.has(chatId)) {
    clearTimeout(activeTimers.get(chatId));
    activeTimers.delete(chatId);
  }

  let statsMessage = "🎮 *پایان بازی*\n\n📊 آمار نهایی:\n\n";

  game.players.sort((a, b) => (b.score || 0) - (a.score || 0));

  game.players.forEach((player, index) => {
    statsMessage += `${index + 1}. ${player.name}: ${player.turns} نوبت | ${
      player.score || 0
    } امتیاز\n`;
  });

  bot.sendMessage(chatId, statsMessage, { parse_mode: "Markdown" });

  delete games[chatId];

  bot.answerCallbackQuery(q.id, {
    text: "✅ بازی پایان یافت",
  });

  saveGames();
}

function handleStats(q, game) {
  const userId = q.from.id;
  let statsMessage = "📊 *آمار بازی*\n\n";

  if (game.started) {
    const currentPlayer = game.players[game.turnIndex];
    statsMessage += `🎯 نوبت کنونی: ${currentPlayer.name}\n`;
    if (game.currentQuestion) {
      statsMessage += `📝 نوع سوال: ${
        game.currentQuestion.type === "truth" ? "حقیقت 💭" : "جرأت 🔥"
      }\n`;
    }
  }

  statsMessage += `\n👥 بازیکنان (${game.players.length}):\n`;

  game.players.forEach((player, index) => {
    const turnIndicator = game.started && index === game.turnIndex ? "🎯 " : "";
    const isYou = player.id === userId ? " (شما) " : "";
    statsMessage += `${turnIndicator}${index + 1}. ${player.name}${isYou}`;
    if (game.started) {
      statsMessage += ` - ${player.turns} نوبت | ${player.score || 0} امتیاز`;
    }
    statsMessage += "\n";
  });

  if (game.started) {
    const startTime = new Date(game.startTime);
    const duration = Math.floor((new Date() - startTime) / 60000);
    statsMessage += `\n⏱ مدت بازی: ${duration} دقیقه`;
    statsMessage += `\n⚙️ حالت: ${
      game.forceQuestionType === "truth"
        ? "حقیقت 💭"
        : game.forceQuestionType === "dare"
        ? "جرأت 🔥"
        : "تصادفی 🎲"
    }`;
  }

  statsMessage += `\n🎮 نوع: ${game.is18Plus ? "18+ 🔞" : "معمولی 👶"}`;

  bot.answerCallbackQuery(q.id, {
    text: statsMessage,
    show_alert: true,
  });
}

function handleShowPlayers(q, game) {
  const userId = q.from.id;

  let playersMessage = "👥 *بازیکنان حاضر در بازی:*\n\n";

  game.players.forEach((player, index) => {
    const isYou = player.id === userId ? " (شما) " : "";
    const isOwner = player.id === game.owner ? " 👑" : "";
    playersMessage += `${index + 1}. ${player.name}${isYou}${isOwner}\n`;
  });

  playersMessage += `\n✅ مجموع: ${game.players.length} بازیکن`;

  bot.answerCallbackQuery(q.id, {
    text: playersMessage,
    show_alert: true,
  });
}

function handleSettings(q, game) {
  const userId = q.from.id;
  const chatId = q.message.chat.id;

  if (userId !== game.owner) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ فقط مدیر بازی می‌تواند تنظیمات را تغییر دهد!",
      show_alert: true,
    });
  }

  let modeText;
  if (game.forceQuestionType === "truth") {
    modeText = "💭 حقیقت";
  } else if (game.forceQuestionType === "dare") {
    modeText = "🔥 جرأت";
  } else {
    modeText = "⚖️ متعادل";
  }

  const settingsMessage =
    `⚙️ *تنظیمات بازی*\n\n` +
    `🎮 حالت بازی: ${game.is18Plus ? "18+ 🔞" : "معمولی 👶"}\n` +
    `📊 نوع سوالات: ${modeText}\n` +
    `⏱ زمان پاسخ: ${game.timerDuration} دقیقه\n` +
    `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
    `👥 تعداد بازیکنان: ${game.players.length}`;

  bot.editMessageText(settingsMessage, {
    chat_id: chatId,
    message_id: q.message.message_id,
    parse_mode: "Markdown",
    reply_markup: getSettingsKeyboard(game),
  });

  bot.answerCallbackQuery(q.id);
}

function handleToggleMode(q, game) {
  const userId = q.from.id;

  if (userId !== game.owner) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ فقط مدیر بازی می‌تواند تنظیمات را تغییر دهد!",
      show_alert: true,
    });
  }

  game.is18Plus = !game.is18Plus;

  bot.answerCallbackQuery(q.id, {
    text: `✅ حالت به ${game.is18Plus ? "18+" : "معمولی"} تغییر کرد`,
  });

  handleSettings(q, game);
}

function handleGameMode(q, game) {
  const userId = q.from.id;
  const chatId = q.message.chat.id;

  if (userId !== game.owner) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ فقط مدیر بازی می‌تواند تنظیمات را تغییر دهد!",
      show_alert: true,
    });
  }

  switch (q.data) {
    case "mode_truth":
      game.forceQuestionType = "truth";
      bot.answerCallbackQuery(q.id, {
        text: "✅ حالت سوالات به 'حقیقت' تغییر کرد",
      });
      break;
    case "mode_dare":
      game.forceQuestionType = "dare";
      bot.answerCallbackQuery(q.id, {
        text: "✅ حالت سوالات به 'جرأت' تغییر کرد",
      });
      break;
    case "mode_balanced":
      game.forceQuestionType = "random";
      bot.answerCallbackQuery(q.id, {
        text: "✅ حالت سوالات به 'متعادل' تغییر کرد",
      });
      break;
  }

  handleSettings(q, game);
}

function handleTimerChange(q, game) {
  const userId = q.from.id;
  const duration = parseInt(q.data.split("_")[1]);

  if (userId !== game.owner) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ فقط مدیر بازی می‌تواند تنظیمات را تغییر دهد!",
      show_alert: true,
    });
  }

  game.timerDuration = duration;

  bot.answerCallbackQuery(q.id, {
    text: `✅ زمان پاسخ به ${duration} دقیقه تغییر کرد`,
  });

  handleSettings(q, game);
}

function handleViewPrevious(q, game) {
  const userId = q.from.id;

  if (!game.previousQuestions || game.previousQuestions.length === 0) {
    return bot.answerCallbackQuery(q.id, {
      text: "📝 هنوز سوالی در تاریخچه وجود ندارد!",
      show_alert: true,
    });
  }

  const lastQuestion =
    game.previousQuestions[game.previousQuestions.length - 1];
  const player = game.players.find((p) => p.id === lastQuestion.playerId);

  if (!lastQuestion || !player) {
    return bot.answerCallbackQuery(q.id, {
      text: "❌ اطلاعات سوال قبلی موجود نیست!",
      show_alert: true,
    });
  }

  const typeEmoji = lastQuestion.type === "truth" ? "💭" : "🔥";
  const typeText = lastQuestion.type === "truth" ? "حقیقت" : "جرأت";

  const previousMessage =
    `👁 *سوال قبلی:*\n\n` +
    `${typeEmoji} *${typeText}*\n` +
    `👤 *بازیکن:* ${player.name}\n\n` +
    `📝 *سوال:*\n${lastQuestion.text}`;

  bot.answerCallbackQuery(q.id, {
    text: previousMessage,
    show_alert: true,
  });
}

function handleBackToGame(q, game) {
  const chatId = q.message.chat.id;
  const userId = q.from.id;

  if (game.started) {
    const message =
      `🎮 *بازی در جریان است*\n\n` +
      `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
      `👥 بازیکنان: ${game.players.length} نفر\n` +
      `🎯 حالت: ${game.is18Plus ? "18+ 🔞" : "معمولی 👶"}\n` +
      `⚙️ تنظیمات: قابل تغییر توسط مدیر\n\n` +
      `برای تغییر تنظیمات از دکمه ⚙️ استفاده کنید.`;

    bot.editMessageText(message, {
      chat_id: chatId,
      message_id: q.message.message_id,
      parse_mode: "Markdown",
      reply_markup: getGameKeyboard(game),
    });
  } else {
    let playerList = "👥 *لیست بازیکنان:*\n";
    game.players.forEach((player, index) => {
      playerList += `${index + 1}. ${player.name}\n`;
    });

    const message =
      `🎮 *جرأت یا حقیقت ${game.is18Plus ? "(18+) 🔞" : "(معمولی) 👶"}*\n\n` +
      `👤 مدیر: ${game.players.find((p) => p.id === game.owner)?.name}\n` +
      `👥 تعداد بازیکنان: ${game.players.length} نفر\n\n` +
      playerList +
      `\nبرای شروع بازی حداقل ۲ بازیکنان شرکت کرده‌اند.`;

    bot.editMessageText(message, {
      chat_id: chatId,
      message_id: q.message.message_id,
      parse_mode: "Markdown",
      reply_markup: getLobbyKeyboard(game),
    });
  }

  bot.answerCallbackQuery(q.id);
}

/* ================== GAME LOGIC FUNCTIONS ================== */
function sendTurn(chatId, game) {
  const player = game.players[game.turnIndex];

  let type;
  if (game.forceQuestionType === "truth") {
    type = "truth";
  } else if (game.forceQuestionType === "dare") {
    type = "dare";
  } else {
    const isTruth = Math.random() * 100 < (game.truthRatio || 50);
    type = isTruth ? "truth" : "dare";
  }

  const typeKey = game.is18Plus ? `${type}18` : type;

  const questions = QUESTIONS[typeKey] ||
    QUESTIONS[type] || ["سوالی موجود نیست"];
  const questionText = questions[Math.floor(Math.random() * questions.length)];

  game.currentQuestion = {
    text: questionText,
    type: type,
    forPlayer: player.id,
    timestamp: new Date().toISOString(),
  };

  if (!game.previousQuestions) {
    game.previousQuestions = [];
  }
  game.previousQuestions.push({
    text: questionText,
    type: type,
    playerId: player.id,
    playerName: player.name,
    timestamp: new Date().toISOString(),
  });

  const typeEmoji = type === "truth" ? "💭" : "🔥";
  const typeText = type === "truth" ? "حقیقت" : "جرأت";

  const message =
    `${typeEmoji} *${typeText}*\n\n` +
    `👤 *بازیکن:* ${player.name}\n\n` +
    `📝 *سوال:*\n${questionText}\n\n` +
    `⏱ *زمان پاسخ:* ${game.timerDuration || 5} دقیقه\n\n` +
    `_پس از پاسخ دادن، دکمه "جواب دادم" را بزنید_`;

  bot
    .sendMessage(chatId, message, {
      parse_mode: "Markdown",
      reply_markup: getGameKeyboard(game),
    })
    .then((msg) => {
      game.lastMessageId = msg.message_id;
    })
    .catch((err) => {
      log(`Error sending turn message: ${err.message}`);
    });

  const duration = (game.timerDuration || 5) * 60000;
  const timerId = setTimeout(() => {
    if (!player.failedTurns) player.failedTurns = 0;
    player.failedTurns++;

    bot.sendMessage(
      chatId,
      `⏰ وقت ${player.name} به پایان رسید! نوبت به بازیکن بعدی می‌رسد.`
    );
    activeTimers.delete(chatId);

    const playersWithFailures = game.players.filter(
      (p) => p.failedTurns && p.failedTurns > 0
    );

    if (playersWithFailures.length >= 2) {
      bot.sendMessage(
        chatId,
        `❌ بازی به دلیل سوختن نوبت دو بازیکن خودکار پایان یافت!`
      );
      endGameAutomatically(chatId, game);
    } else {
      nextTurn(chatId, game);
    }
  }, duration);

  activeTimers.set(chatId, timerId);

  saveGames();
}

function nextTurn(chatId, game) {
  if (activeTimers.has(chatId)) {
    clearTimeout(activeTimers.get(chatId));
    activeTimers.delete(chatId);
  }

  game.turnIndex = (game.turnIndex + 1) % game.players.length;

  if (game.lastMessageId) {
    bot.deleteMessage(chatId, game.lastMessageId).catch(() => {});
    game.lastMessageId = null;
  }

  sendTurn(chatId, game);
}

function endGameAutomatically(chatId, game) {
  if (activeTimers.has(chatId)) {
    clearTimeout(activeTimers.get(chatId));
    activeTimers.delete(chatId);
  }

  let statsMessage = "🎮 *پایان خودکار بازی*\n\n";
  statsMessage += "⏰ بازی به دلیل سوختن نوبت دو بازیکن پایان یافت!\n\n";

  statsMessage += "📊 آمار نهایی:\n\n";

  const failedPlayers = game.players.filter(
    (p) => p.failedTurns && p.failedTurns > 0
  );
  const passedPlayers = game.players.filter(
    (p) => !p.failedTurns || p.failedTurns === 0
  );

  if (failedPlayers.length > 0) {
    statsMessage += "❌ بازیکنان سوخته:\n";
    failedPlayers.forEach((player, index) => {
      statsMessage += `${index + 1}. ${player.name} - ${
        player.failedTurns || 0
      } بار سوخت\n`;
    });
    statsMessage += "\n";
  }

  if (passedPlayers.length > 0) {
    statsMessage += "✅ بازیکنان بدون سوخت:\n";
    passedPlayers.forEach((player, index) => {
      statsMessage += `${index + 1}. ${player.name} - ${
        player.turns || 0
      } نوبت | ${player.score || 0} امتیاز\n`;
    });
  }

  bot.sendMessage(chatId, statsMessage, { parse_mode: "Markdown" });

  delete games[chatId];

  saveGames();
}

function nextTurn(chatId, game) {
  if (activeTimers.has(chatId)) {
    clearTimeout(activeTimers.get(chatId));
    activeTimers.delete(chatId);
  }

  game.turnIndex = (game.turnIndex + 1) % game.players.length;

  if (game.lastMessageId) {
    bot.deleteMessage(chatId, game.lastMessageId).catch(() => {});
    game.lastMessageId = null;
  }

  sendTurn(chatId, game);
}

/* ================== CLEANUP ================== */
const cleanupOldGames = () => {
  //   log("Running cleanup for old games...");
  const now = Date.now();
  let cleaned = 0;

  for (const chatId in games) {
    const game = games[chatId];
    if (game.lastActivity && now - game.lastActivity > 3600000) {
      if (activeTimers.has(chatId)) {
        clearTimeout(activeTimers.get(chatId));
        activeTimers.delete(chatId);
      }
      delete games[chatId];
      cleaned++;
    }
  }

  if (cleaned > 0) {
    saveGames();
    log(`Cleaned ${cleaned} old games`);
  }
};

setInterval(cleanupOldGames, 1800000);

/* ================== SHUTDOWN HANDLER ================== */
process.on("SIGINT", () => {
  log("Bot shutting down...");

  activeTimers.forEach((timerId) => {
    clearTimeout(timerId);
  });

  saveGames();
  process.exit(0);
});

process.on("SIGTERM", () => {
  log("Bot terminating...");

  activeTimers.forEach((timerId) => {
    clearTimeout(timerId);
  });

  saveGames();
  process.exit(0);
});

log("=== Bot Started ===");
// log(`Loaded ${Object.keys(games).length} games from storage`);