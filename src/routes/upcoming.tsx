import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { AppBar, AppShell, IconButton, Screen } from "@/components/shelf/AppShell";
import { listWorks } from "@/db";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/upcoming")({
  head: () => ({
    meta: [
      { title: "Upcoming releases — Shelf" },
      {
        name: "description",
        content: "A month view of expected chapters and activity from your library.",
      },
      { property: "og:title", content: "Upcoming — Shelf" },
      { property: "og:description", content: "See which days have library activity." },
    ],
  }),
  component: UpcomingScreen,
});

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function UpcomingScreen() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [activeDays, setActiveDays] = useState<Set<number>>(new Set());

  useEffect(() => {
    void listWorks().then((works) => {
      const daysSet = new Set<number>();
      for (const work of works) {
        const d = new Date(work.updatedAt);
        if (d.getFullYear() === year && d.getMonth() === month) {
          daysSet.add(d.getDate());
        }
      }
      setActiveDays(daysSet);
    });
  }, [month, year]);

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells = useMemo(
    () => [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)],
    [days, offset],
  );
  const today = year === now.getFullYear() && month === now.getMonth() ? now.getDate() : -1;

  const prevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <AppShell>
      <AppBar
        title="Upcoming"
        leading={
          <Link
            to="/updates"
            aria-label="Back"
            className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-5" />
          </Link>
        }
      />
      <Screen>
        <div className="mx-auto max-w-md sm:max-w-lg">
          <div className="flex items-center justify-between py-2">
            <p className="text-base font-medium">
              {MONTHS[month]} {year}
            </p>
            <div className="flex items-center">
              <IconButton label="Previous month" onClick={prevMonth}>
                <ChevronLeft className="size-5" />
              </IconButton>
              <IconButton label="Next month" onClick={nextMonth}>
                <ChevronRight className="size-5" />
              </IconButton>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 pb-1 text-center text-xs text-muted-foreground">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <span key={`${d}-${i}`}>{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, i) => (
              <div
                key={i}
                className="flex aspect-square flex-col items-center justify-center gap-1"
              >
                {day ? (
                  <>
                    <span
                      className={cn(
                        "grid size-8 place-items-center rounded-full text-sm",
                        day === today
                          ? "border border-primary text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {day}
                    </span>
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        activeDays.has(day) ? "bg-primary" : "bg-transparent",
                      )}
                    />
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </Screen>
    </AppShell>
  );
}
