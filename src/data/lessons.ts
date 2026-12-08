import type { LessonSeed } from "../types/content";

/**
 * Starter curriculum. Figures are worked examples for teaching, not live
 * market data. Edit freely and re-run `npm run db:seed` (it upserts by slug).
 */
export const lessons: LessonSeed[] = [
  {
    slug: "what-is-a-stock",
    order: 1,
    title: "What is a stock?",
    summary: "Owning a small piece of a real company, and why its price moves.",
    minutes: 3,
    level: "beginner",
    content: {
      read: [
        {
          heading: "A piece of a company",
          body: "A stock (also called a share) is a tiny slice of ownership in a company. If Microsoft is a giant cake, one share is one crumb. Own a crumb and you own part of the business: its profits, its growth and its risks.",
        },
        {
          heading: "Why the price moves",
          body: "The price is what buyers are willing to pay right now. When people expect a company to earn more in future, more of them want to buy, and the price rises. Bad news does the opposite. In the short run prices are noisy; over many years they tend to follow how much the company actually earns.",
        },
        {
          heading: "Two ways you make money",
          body: "1) The price goes up and you sell for more than you paid. 2) The company shares some of its profit with owners as a dividend. Some companies do both, some only one.",
        },
      ],
      visual: {
        kind: "flow",
        title: "How owning a share works",
        steps: [
          { label: "Company", value: "Microsoft", note: "Earns money selling software and cloud" },
          { label: "Split into shares", value: "~7.4 billion", note: "Each share is one slice of ownership" },
          { label: "You buy one slice", value: "1 share", note: "Now you own part of the business" },
          { label: "Company grows", value: "Price ↑", tone: "good", note: "Your slice is worth more" },
          { label: "Company struggles", value: "Price ↓", tone: "bad", note: "Your slice is worth less" },
        ],
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "Imagine your friend opens a bakery.", big: "🍰", sub: "She needs ₦1,000,000 to start." },
          { caption: "She splits the bakery into 100 equal pieces.", big: "100 shares", sub: "₦10,000 each" },
          { caption: "You buy 1 piece.", big: "1%", sub: "You now own 1% of the bakery" },
          { caption: "The bakery becomes popular. Everyone wants a piece.", big: "₦15,000", sub: "Your piece is now worth more" },
          { caption: "That's a stock. Microsoft is just a much bigger bakery.", big: "📈", sub: "Same idea, bigger scale" },
        ],
      },
      quiz: [
        {
          question: "What do you own when you buy a share?",
          options: ["A loan to the company", "A small part of the company", "A product the company makes", "A savings account"],
          answer: 1,
          explanation: "A share is a slice of ownership. A loan to a company is a bond, which is different.",
        },
        {
          question: "Why does a share price usually rise?",
          options: ["The company prints more shares", "People expect the company to earn more", "The government sets it", "It always rises over time"],
          answer: 1,
          explanation: "Prices move with expectations about future profits. Nothing guarantees they rise.",
        },
        {
          question: "Which is a way stock owners can earn money?",
          options: ["Dividends", "Interest from the bank", "Airtime bonuses", "Tax refunds"],
          answer: 0,
          explanation: "Owners earn through price growth and, for some companies, dividends.",
        },
      ],
      practice: {
        prompt: "Open practice mode and look at the list of companies. Pick one and read what it does before buying anything.",
        focus: "portfolio",
      },
    },
  },
  {
    slug: "fractional-shares",
    order: 2,
    title: "Buying a piece of a share",
    summary: "How $50 can buy part of a $500 share.",
    minutes: 3,
    level: "beginner",
    content: {
      read: [
        {
          heading: "You don't need the full price",
          body: "Some shares cost hundreds of dollars each. Many investing apps let you buy a fraction instead: you choose an amount of money, not a number of shares.",
        },
        {
          heading: "The maths",
          body: "Fraction you get = amount you invest ÷ share price. With $50 and a $500 share, you get 50 ÷ 500 = 0.1 of a share. If the price rises 10% to $550, your 0.1 share is worth $55.",
        },
        {
          heading: "Same gains, same losses",
          body: "A fraction moves exactly like a full share, just smaller. A 10% rise or fall affects your $50 by 10% too.",
        },
      ],
      visual: {
        kind: "bars",
        title: "What $50 buys at different share prices",
        unit: "shares",
        bars: [
          { label: "$50 share", amount: 1, note: "1 full share" },
          { label: "$100 share", amount: 0.5, note: "half a share" },
          { label: "$500 share", amount: 0.1, note: "one tenth" },
          { label: "$1,000 share", amount: 0.05, note: "one twentieth" },
        ],
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "One Microsoft share costs about $500.", big: "$500", sub: "Too much for a first try" },
          { caption: "But you only have $50.", big: "$50", sub: "Still enough" },
          { caption: "The app sells you a slice of one share.", big: "0.1", sub: "One tenth of a share" },
          { caption: "The price goes up 10%.", big: "$55", sub: "Your slice grew too" },
          { caption: "Small money, same rules.", big: "✅", sub: "Fractions behave like full shares" },
        ],
      },
      quiz: [
        {
          question: "A share costs $400. You invest $40. How much of a share do you own?",
          options: ["1 share", "0.4 shares", "0.1 shares", "10 shares"],
          answer: 2,
          explanation: "40 ÷ 400 = 0.1.",
        },
        {
          question: "Your 0.1 share was worth $50. The price rises 20%. What is it worth now?",
          options: ["$52", "$60", "$70", "$100"],
          answer: 1,
          explanation: "A 20% rise on $50 is $10, so $60.",
        },
      ],
      practice: {
        prompt: "In practice mode, buy $20 of a company priced above $100 and check how much of a share you got.",
        focus: "buy",
        symbol: "MSFT",
      },
    },
  },
  {
    slug: "exchange-rate-spread",
    order: 3,
    title: "The hidden cost: exchange rates",
    summary: "Why ₦60,000 might only become $41, not $44.",
    minutes: 4,
    level: "beginner",
    content: {
      read: [
        {
          heading: "Two rates, one dollar",
          body: "The official rate is the benchmark you see in the news. Apps usually convert near the parallel (street) rate instead, which gives you fewer dollars for the same naira.",
        },
        {
          heading: "A real example",
          body: "At ₦1,367/$ (official), ₦60,000 is about $43.90. An app converting at about ₦1,463/$ gives you $41. That missing $2.90 (about 6.6%) is a cost you pay before buying anything.",
        },
        {
          heading: "How to lose less",
          body: "Compare the conversion rate across apps before funding. Convert once in a bigger batch instead of many small top-ups. If you already earn dollars, fund in dollars and skip the conversion.",
        },
      ],
      visual: {
        kind: "compare",
        title: "Same ₦60,000, two rates",
        left: {
          title: "Official rate",
          steps: [
            { label: "Rate", value: "₦1,367 / $" },
            { label: "You get", value: "$43.90", tone: "good" },
          ],
        },
        right: {
          title: "App rate",
          steps: [
            { label: "Rate", value: "₦1,463 / $" },
            { label: "You get", value: "$41.00", tone: "bad" },
            { label: "Hidden cost", value: "≈ $2.90 (6.6%)", tone: "bad" },
          ],
        },
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "You send ₦60,000 to an investing app.", big: "₦60,000" },
          { caption: "The news says a dollar costs ₦1,367.", big: "$43.90", sub: "What you expect" },
          { caption: "The app converts at ₦1,463.", big: "$41.00", sub: "What you actually get" },
          { caption: "You lost about 6.6% before investing a kobo.", big: "−$2.90" },
          { caption: "Always check the rate before you fund.", big: "🔍" },
        ],
      },
      quiz: [
        {
          question: "An app converts ₦70,000 at ₦1,400/$. How many dollars do you get?",
          options: ["$40", "$50", "$70", "$140"],
          answer: 1,
          explanation: "70,000 ÷ 1,400 = 50.",
        },
        {
          question: "Which choice usually reduces conversion costs?",
          options: ["Many small top-ups", "Converting once in a larger batch", "Converting at night", "Using a bigger phone"],
          answer: 1,
          explanation: "Fewer conversions means fewer spreads and fixed fees.",
        },
      ],
      practice: {
        prompt: "Convert ₦30,000 to dollars in practice mode. Compare what you got with the official rate shown beside it.",
        focus: "convert",
      },
    },
  },
  {
    slug: "fees",
    order: 4,
    title: "Fees and small amounts",
    summary: "Why fees matter more when you invest a little.",
    minutes: 3,
    level: "beginner",
    content: {
      read: [
        {
          heading: "Percentage fees",
          body: "Many apps charge a percentage per trade, for example 1.5% to buy and 1.5% to sell. Buy and sell once and about 3% is gone.",
        },
        {
          heading: "Fixed fees hurt small amounts",
          body: "A $1 fixed fee is 0.1% of $1,000 but 2% of $50. With small amounts, look for apps without fixed fees.",
        },
        {
          heading: "Trade less, hold longer",
          body: "Every buy and sell costs something. Buying good companies and holding them for years keeps more of your money working.",
        },
      ],
      visual: {
        kind: "bars",
        title: "A $1 fixed fee as a share of what you invest",
        unit: "%",
        bars: [
          { label: "$20", amount: 5, tone: "bad" },
          { label: "$50", amount: 2, tone: "bad" },
          { label: "$200", amount: 0.5, tone: "neutral" },
          { label: "$1,000", amount: 0.1, tone: "good" },
        ],
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "Ada buys $50 of stock with a 1.5% fee.", big: "−$0.75" },
          { caption: "Next week she gets nervous and sells.", big: "−$0.75", sub: "Another fee" },
          { caption: "The price didn't even move.", big: "$48.50", sub: "She lost $1.50 doing nothing" },
          { caption: "Fees reward patience.", big: "⏳" },
        ],
      },
      quiz: [
        {
          question: "You buy $100 of stock with a 1.5% fee. What is the fee?",
          options: ["$0.15", "$1.50", "$15", "$1"],
          answer: 1,
          explanation: "1.5% of $100 is $1.50.",
        },
        {
          question: "Why do fixed fees hurt small investments more?",
          options: ["They are a bigger share of a small amount", "They are illegal", "They only apply to big investors", "They grow every year"],
          answer: 0,
          explanation: "$1 is 2% of $50 but only 0.1% of $1,000.",
        },
      ],
      practice: {
        prompt: "Buy any company in practice mode and look at the fee line on the receipt.",
        focus: "buy",
      },
    },
  },
  {
    slug: "dividends",
    order: 5,
    title: "Dividends and the 30% US tax",
    summary: "What dividends are, and what reaches you from Nigeria.",
    minutes: 4,
    level: "beginner",
    content: {
      read: [
        {
          heading: "Profit you get paid",
          body: "A dividend is cash a company pays its owners from its profits. Microsoft pays every quarter; it paid $0.98 per share for its December 2026 payment.",
        },
        {
          heading: "The tax bit",
          body: "Nigeria and the US have no tax treaty, so the US usually withholds 30% of dividends paid to Nigerian investors before the money reaches you.",
        },
        {
          heading: "What $50 really earns",
          body: "$50 buys about 0.1 of a $500 share. 0.1 × $3.92 a year ≈ $0.39, minus 30% ≈ $0.27 a year. With small amounts, dividends are a bonus; most of the growth comes from the share price.",
        },
      ],
      visual: {
        kind: "flow",
        title: "Where your Microsoft dividend goes",
        steps: [
          { label: "Yearly dividend per share", value: "$3.92" },
          { label: "You own", value: "0.1 share" },
          { label: "Before tax", value: "$0.39" },
          { label: "US withholds 30%", value: "−$0.12", tone: "bad" },
          { label: "Reaches you", value: "≈ $0.27", tone: "good" },
        ],
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "Microsoft made a profit this quarter.", big: "💰" },
          { caption: "It shares $0.98 for every share.", big: "$0.98", sub: "per share, per quarter" },
          { caption: "You own 0.1 of a share.", big: "$0.098" },
          { caption: "The US keeps 30% as tax.", big: "$0.069", sub: "What lands in your account" },
          { caption: "Small now. It grows as you add more.", big: "🌱" },
        ],
      },
      quiz: [
        {
          question: "What is a dividend?",
          options: ["A fee you pay the app", "Cash a company pays owners from profit", "A type of loan", "A new share you must buy"],
          answer: 1,
          explanation: "Dividends are profit shared with owners.",
        },
        {
          question: "A $10 dividend is paid to a Nigerian investor in a US stock. Roughly how much arrives after US withholding?",
          options: ["$10", "$9", "$7", "$3"],
          answer: 2,
          explanation: "30% of $10 is withheld, leaving $7.",
        },
      ],
      practice: {
        prompt: "Buy a dividend-paying company in practice mode, then fast-forward 90 days and look for the dividend in your history.",
        focus: "advance",
        symbol: "MSFT",
      },
    },
  },
  {
    slug: "currency-risk",
    order: 6,
    title: "Naira stocks vs dollar stocks",
    summary: "How the exchange rate quietly changes your returns.",
    minutes: 4,
    level: "beginner",
    content: {
      read: [
        {
          heading: "Two kinds of stock",
          body: "Nigerian Exchange (NGX) stocks like Seplat are priced in naira. US stocks like Microsoft are priced in dollars.",
        },
        {
          heading: "Currency risk",
          body: "If the naira weakens, a naira stock can rise in naira but still lose value in dollars. A dollar stock protects you from naira weakness, but you pay the conversion cost to get in.",
        },
        {
          heading: "Neither is always better",
          body: "Many investors hold some of each. What matters is knowing which risk you are taking.",
        },
      ],
      visual: {
        kind: "compare",
        title: "Naira weakens 10% in a year",
        left: {
          title: "Naira stock",
          steps: [
            { label: "Price in naira", value: "+5%", tone: "good" },
            { label: "Value in dollars", value: "≈ −5%", tone: "bad" },
          ],
        },
        right: {
          title: "Dollar stock",
          steps: [
            { label: "Price in dollars", value: "+5%", tone: "good" },
            { label: "Value in naira", value: "≈ +17%", tone: "good" },
          ],
        },
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "You own ₦100,000 of a Nigerian stock.", big: "₦100,000" },
          { caption: "It rises 5% this year.", big: "₦105,000", sub: "Looks like a win" },
          { caption: "But the naira lost 10% against the dollar.", big: "📉 ₦" },
          { caption: "In dollars, you're slightly down.", big: "≈ −5%" },
          { caption: "Always ask: up in which currency?", big: "🤔" },
        ],
      },
      quiz: [
        {
          question: "A naira stock rises 5% while the naira weakens 10% against the dollar. In dollars, your investment…",
          options: ["Rose about 15%", "Rose about 5%", "Fell about 5%", "Didn't change"],
          answer: 2,
          explanation: "1.05 × 0.90 ≈ 0.945, so roughly a 5% loss in dollar terms.",
        },
        {
          question: "What protects you from the naira weakening?",
          options: ["Holding dollar-priced assets", "Holding more naira cash", "Buying airtime", "Trading every day"],
          answer: 0,
          explanation: "Dollar assets keep their dollar value when the naira falls.",
        },
      ],
      practice: {
        prompt: "Hold one naira stock and one dollar stock in practice mode, fast-forward 30 days, and compare both in naira and in dollars.",
        focus: "advance",
      },
    },
  },
  {
    slug: "bull-vs-bear",
    order: 7,
    title: "Bull case vs bear case",
    summary: "Look at the best and worst argument before you buy.",
    minutes: 4,
    level: "intermediate",
    content: {
      read: [
        {
          heading: "Two sides of every stock",
          body: "The bull case is the best argument for why a stock will do well. The bear case is the best argument for why it won't. Good investors read both.",
        },
        {
          heading: "Example: ASML",
          body: "Bull: it is the only maker of the most advanced chip-printing machines, and AI needs more chips. Bear: the shares are expensive compared with profits, and China export rules can hurt sales.",
        },
        {
          heading: "Expensive isn't the same as bad",
          body: "A great company can still be a poor buy if its price already assumes everything goes perfectly. The price-to-earnings ratio (P/E) tells you how many dollars you pay for each dollar of yearly profit.",
        },
      ],
      visual: {
        kind: "compare",
        title: "ASML in one glance",
        left: {
          title: "🐂 Bull case",
          steps: [
            { label: "Only maker of EUV machines", tone: "good" },
            { label: "AI drives chip demand", tone: "good" },
            { label: "Huge order backlog", tone: "good" },
          ],
        },
        right: {
          title: "🐻 Bear case",
          steps: [
            { label: "High price vs profits", tone: "bad" },
            { label: "China export limits", tone: "bad" },
            { label: "Chip spending is cyclical", tone: "bad" },
          ],
        },
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "You hear a stock is 'the next big thing'.", big: "🔥" },
          { caption: "That's the bull case. Now flip it.", big: "🐂 → 🐻" },
          { caption: "What could go wrong? Who could compete? Is it already expensive?", big: "?" },
          { caption: "If you can't answer, you're not ready to buy.", big: "⏸" },
        ],
      },
      quiz: [
        {
          question: "What is a 'bear case'?",
          options: ["The best argument for a stock", "The best argument against a stock", "A type of fee", "A government report"],
          answer: 1,
          explanation: "Bear = the case against; bull = the case for.",
        },
        {
          question: "A company earns $2 per share and the share costs $80. What is its P/E?",
          options: ["4", "40", "80", "160"],
          answer: 1,
          explanation: "80 ÷ 2 = 40. You pay $40 for each $1 of yearly profit.",
        },
      ],
      practice: {
        prompt: "Before your next practice buy, write one reason for and one reason against in your head.",
        focus: "buy",
      },
    },
  },
  {
    slug: "small-and-steady",
    order: 8,
    title: "Small and steady",
    summary: "Adding a little every month, and staying calm when prices drop.",
    minutes: 3,
    level: "beginner",
    content: {
      read: [
        {
          heading: "Investing regularly",
          body: "Putting in a fixed amount every month (for example $10–$20) is called dollar-cost averaging. You buy more shares when prices are low and fewer when they are high.",
        },
        {
          heading: "Drops are normal",
          body: "Even strong companies fall 10–20% at times. Selling in a panic locks in the loss. If the reason you bought is still true, a drop can be a chance to add more.",
        },
        {
          heading: "Time does the heavy lifting",
          body: "Most growth comes from staying invested for years, not from perfect timing.",
        },
      ],
      visual: {
        kind: "bars",
        title: "$20 a month: shares bought at each price",
        unit: "shares",
        bars: [
          { label: "Month 1 · $500", amount: 0.04 },
          { label: "Month 2 · $400", amount: 0.05, tone: "good", note: "price fell, you got more" },
          { label: "Month 3 · $450", amount: 0.044 },
          { label: "Month 4 · $550", amount: 0.036, note: "price rose, you got less" },
        ],
      },
      story: {
        videoUrl: null,
        scenes: [
          { caption: "Every month, Tunde invests $20.", big: "$20 / month" },
          { caption: "Month 2, prices drop. Everyone panics.", big: "📉" },
          { caption: "Tunde's $20 buys more shares than usual.", big: "+25% shares" },
          { caption: "Prices recover. Those cheap shares pay off.", big: "📈" },
          { caption: "Steady beats perfect.", big: "🐢" },
        ],
      },
      quiz: [
        {
          question: "What is dollar-cost averaging?",
          options: ["Buying only when prices are lowest", "Investing a fixed amount on a regular schedule", "Converting dollars to naira", "Selling when prices drop"],
          answer: 1,
          explanation: "A fixed amount on a schedule, whatever the price.",
        },
        {
          question: "Your stock drops 15% but nothing about the company has changed. What do many long-term investors do?",
          options: ["Sell everything immediately", "Hold, or add a little more", "Delete the app", "Switch to a random stock"],
          answer: 1,
          explanation: "If the reason you bought still holds, drops are often a chance to buy more.",
        },
      ],
      practice: {
        prompt: "Fast-forward 30 days at a time and buy a small amount each 'month'. Watch your average cost.",
        focus: "advance",
      },
    },
  },
];
