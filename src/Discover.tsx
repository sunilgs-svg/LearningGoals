import Live from "./Live";
import { useState } from "react";
import { Search, ArrowRight } from "lucide-react";
import type { Course } from "./course";
function path(
  title: string,
  source: string,
  url: string,
  level: string,
  topic: string,
  minutes: number,
  steps: string[],
) {
  const course: Course = {
    title,
    modules: [
      {
        title: source,
        lessons: steps.map((step) => {
          const [title, notes] = step.split("|");
          return { title, notes, url, minutes };
        }),
      },
    ],
  };
  return { course, source, level, topic, url, time: minutes * steps.length };
}
export const catalog = [
  path(
    "Python for everyday tasks",
    "Python Tutorial",
    "https://docs.python.org/3/tutorial/",
    "Intermediate",
    "Programming",
    30,
    [
      "Calculate a weekly budget|Use variables and arithmetic to show the daily limit for seven days.",
      "Organize a shopping list|Sort five items, remove a duplicate and print the list.",
      "Write a reusable function|Return the sum of purchases above a threshold. Test an empty list.",
      "Save a spending report|Write totals to a text file and read it back to verify the result.",
    ],
  ),
  path(
    "Build your first website",
    "MDN Learn",
    "https://developer.mozilla.org/en-US/docs/Learn_web_development",
    "Beginner",
    "Web",
    25,
    [
      "Structure a profile page|Use headings, a short bio and an accessible link.",
      "Style the profile with CSS|Add readable type, spacing and a contrasting background.",
      "Adapt the page to mobile|Use a flexible layout. Check that no text clips at 360px.",
      "Add a theme switch|Toggle a CSS class with a keyboard-accessible button.",
    ],
  ),
  path(
    "SQL for data analysis",
    "PostgreSQL Tutorial",
    "https://www.postgresql.org/docs/current/tutorial.html",
    "Intermediate",
    "Data",
    35,
    [
      "Create a small orders table|Include customer, price and date. Insert five orders.",
      "Filter and sort results|List the three largest orders using ORDER BY and LIMIT.",
      "Compute customer totals|Group by customer and check the sums by hand.",
      "Join orders and customers|Include customers without orders using a left join.",
    ],
  ),
  path(
    "Version control with Git",
    "Pro Git",
    "https://git-scm.com/book/en/v2",
    "Beginner",
    "Programming",
    20,
    [
      "Start a practice repository|Initialize an empty folder and inspect its status.",
      "Record two small commits|Stage a README, commit it, edit it and commit again. Compare the versions.",
      "Merge a feature branch|Create a branch for a new file, commit it and merge it into your main branch.",
    ],
  ),
  path(
    "Computer science essentials",
    "Harvard CS50x",
    "https://cs50.harvard.edu/x/",
    "Beginner",
    "Programming",
    45,
    [
      "Explore algorithms with Scratch|Use the Week 0 materials to build a loop with a conditional.",
      "Learn how C represents numbers|Follow the introduction to C and change a program to print a calculation.",
      "Work with arrays|Calculate the average of five values using a loop.",
      "Compare search strategies|Trace linear and binary search on eight sorted cards. Count comparisons.",
    ],
  ),
  path(
    "Statistics in practice",
    "Khan Academy",
    "https://www.khanacademy.org/math/statistics-probability",
    "Beginner",
    "Data",
    25,
    [
      "Describe a data set|Record ten values and find the mean and median.",
      "Measure variation|Compare the ranges of two samples with the same mean.",
      "Explain an outlier|Add an extreme value and compare how the mean and median change.",
      "Visualize a distribution|Draw a histogram and explain the most common interval.",
    ],
  ),
];
export default function Discover({ choose }: { choose: (c: Course) => void }) {
  const [q, search] = useState(""),
    [level, setLevel] = useState("All levels");
  const matches = catalog.filter(
    (x) =>
      (level === "All levels" || level === x.level) &&
      [
        x.course.title,
        x.source,
        x.topic,
        ...x.course.modules[0].lessons.map((l) => l.title),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <section className="discover">
      <header>
        <h2>Discover courses</h2>
        <small>
          {matches.length} of {catalog.length} plans
        </small>
      </header>
      <p>
        Short study plans built around free resources. Preview a schedule before
        adding anything.
      </p>
      <Live choose={choose} />
      <h3>Curated plans</h3>
      <div className="filters">
        <label>
          <Search />
          <input
            type="search"
            aria-label="Search courses"
            placeholder="Search topic, skill or provider"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by level"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          {["All levels", "Beginner", "Intermediate"].map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>
      <div className="catalog">
        {matches.map((x) => (
          <div className="courseCard" key={x.url}>
            <small>
              {x.topic} · {x.level}
            </small>
            <h3>{x.course.title}</h3>
            <a href={x.url} target="_blank" rel="noopener noreferrer">
              {x.source} ↗
            </a>
            <footer>
              <small>
                {x.course.modules[0].lessons.length} lessons · {x.time} min
              </small>
              <button
                aria-label={"Preview " + x.course.title}
                onClick={() => choose(x.course)}
              >
                Preview <ArrowRight />
              </button>
            </footer>
          </div>
        ))}
      </div>
      {!matches.length && (
        <p>No matches. Try a broader search or build a course below.</p>
      )}
    </section>
  );
}
