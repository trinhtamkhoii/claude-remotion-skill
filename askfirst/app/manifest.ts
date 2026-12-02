import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AskFirst: is it a scam?",
    short_name: "AskFirst",
    description: "Take a screenshot, tap one button, and find out if it's a scam.",
    start_url: "/",
    display: "standalone",
    background_color: "#fbf8f2",
    theme_color: "#1f5f52",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Android: lets people pick "AskFirst" from the Share menu of a text message or email.
    share_target: {
      action: "/",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  } as MetadataRoute.Manifest;
}
