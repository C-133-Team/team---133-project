/** @type {import('tailwindcss').Config} */
// Дизайн-токены Tempo: тёмные чернильные тона, шалфейный акцент, приглушённая
// терракота (clay) и тёплый песочный (sand) для графа.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0E0E0F",
          900: "#121212",
          850: "#161616",
          800: "#1A1A1B",
          750: "#1F1F20",
          700: "#242425",
          600: "#2E2E30",
        },
        sage: {
          300: "#A8C3AE",
          400: "#8FAD97",
          500: "#6B8E71",
          600: "#5C7D62",
          700: "#4E6B53",
        },
        fg: {
          DEFAULT: "#E5E5E5",
          soft: "#B0B0B0",
          muted: "#9A9A9A",
        },
        clay: "#B3675C",
        sand: "#C9A96E",
        line: "rgba(255,255,255,0.055)",
      },
      fontFamily: {
        sans: [
          "Inter Variable",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        display: ["Playfair Display", "Georgia", "serif"],
      },
      borderRadius: {
        card: "12px",
        input: "10px",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(0,0,0,0.4)",
        lift: "0 8px 24px rgba(0,0,0,0.35)",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};
