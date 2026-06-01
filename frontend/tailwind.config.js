/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        ink: "#12201a",
        campus: "#1f7a55",
        saffron: "#d89222",
        brick: "#9b3d32"
      },
      boxShadow: {
        soft: "0 18px 50px rgba(18, 32, 26, 0.10)"
      }
    }
  },
  plugins: []
};
