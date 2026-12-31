import { LocationProvider, Router } from "preact-iso";
import { DealerPage } from "./pages/DealerPage.js";
import { DisplayPage } from "./pages/DisplayPage.js";
import { GuidePage } from "./pages/GuidePage.js";
import { LandingPage } from "./pages/LandingPage.js";
import { SoloPage } from "./pages/SoloPage.js";
import { SoloDisplayPage } from "./pages/SoloDisplayPage.js";
import { SoloPlayPage } from "./pages/SoloPlayPage.js";
import { SyncErrorPage } from "./pages/SyncErrorPage.js";
import { PlayPage } from "./pages/PlayPage.js";
import { TableCreatedPage } from "./pages/TableCreatedPage.js";
import { VerifyPage } from "./pages/VerifyPage.js";
import { ConfirmProvider } from "./ui/ConfirmSheet.js";
import { PromptProvider } from "./ui/PromptSheet.js";
import { UpdatePrompt } from "./pwa/UpdatePrompt.js";
import { ToastProvider } from "./ui/Toast.js";

export function App() {
  return (
    <ToastProvider>
      <UpdatePrompt />
      <ConfirmProvider>
        <PromptProvider>
          <LocationProvider>
            <Router>
              <LandingPage path="/" />
              <GuidePage path="/guide" />
              <SoloPage path="/solo/:game" />
              <SoloPlayPage path="/solo/:game/play" />
              <SoloDisplayPage path="/solo/:game/display" />
              <PlayPage path="/play/:code" />
              <DealerPage path="/dealer/:code" />
              <DisplayPage path="/display/:code" />
              <TableCreatedPage path="/created/:code" />
              <SyncErrorPage path="/sync-error" />
              <VerifyPage path="/verify" />
            </Router>
          </LocationProvider>
        </PromptProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
