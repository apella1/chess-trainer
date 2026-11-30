import { useNavigate } from "react-router-dom";
import { APP, FEATURES } from "@/lib/brand";

interface FeatureCardProps {
  icon: string;
  title: string;
  desc: string;
  route: string | null;
}

function FeatureCard({ icon, title, desc, route }: FeatureCardProps) {
  const navigate = useNavigate();
  const clickable = route !== null;

  return (
    <div
      onClick={clickable ? () => navigate(route!) : undefined}
      className={`rounded-lg border p-4 transition hover:border-foreground/20 hover:shadow-sm ${
        clickable ? "cursor-pointer hover:bg-muted/30" : ""
      }`}
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="text-2xl">{icon}</span>
        {clickable && (
          <span className="ml-auto text-xs text-muted-foreground opacity-60">→</span>
        )}
      </div>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      {/* Hero */}
      <div className="mb-12 text-center">
        <div className="mb-4 text-5xl">{APP.icon}</div>
        <h1 className="text-4xl font-bold tracking-tight">{APP.name}</h1>
        <p className="mt-2 text-lg text-muted-foreground">{APP.tagline}</p>
      </div>

      {/* Actions */}
      <div className="mb-12 flex justify-center gap-3">
        {/* Public page: no API calls (AGENTS rule 15). The app checks the session itself. */}
        <button
          onClick={() => navigate("/register")}
          className="rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
        >
          Create an account →
        </button>
        <button
          onClick={() => navigate("/login")}
          className="rounded-lg border px-6 py-2.5 text-sm font-medium transition hover:bg-muted"
        >
          Sign in
        </button>
      </div>

      {/* Feature cards — clickable if a route is defined */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {FEATURES.slice(0, 3).map((f) => (
          <FeatureCard key={f.title} icon={f.icon} title={f.title} desc={f.desc} route={f.route} />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FEATURES.slice(3).map((f) => (
          <FeatureCard key={f.title} icon={f.icon} title={f.title} desc={f.desc} route={f.route} />
        ))}
      </div>
    </div>
  );
}
