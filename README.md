# Gradebook

Gradebook tracks subjects, grades, credit hours, semester GPAs, and cumulative GPA. It runs in a browser and saves changes locally.

[Open Gradebook](https://nmi1229.github.io/gradebook/)

## Run locally

Open a terminal in this directory, run `python3 -m http.server 8000`, and open `http://localhost:8000`.

To build a single HTML file that opens directly in a browser, run `node scripts/build.mjs` and open `Gradebook.html`. A single browser location keeps its own saved semesters.

## How it calculates

- **Weighted categories** average earned and possible points within each category. The course grade uses the category weights and becomes final once positive-weight categories have scores for all their assessments and the weights total 100%.
- **Total points** divides earned points by possible points for scored assessments. An empty score stays pending. Enter 0 to record a zero.
- **Final letter grade** records a result for a completed subject. Use it to enter older semesters.
- **GPA** divides the sum of each graded course’s GPA points times its credits by the total graded credits. Running results are labeled estimates until the included grades are final. The default scale is KSU 5.0, with a 4.0 scale available in settings.

The grading rules build on the [subject grade calculator](https://github.com/NMI1229/grade-calculator) and [KSU GPA calculator](https://github.com/NMI1229/ksu-gpa-calculator).

Run calculation tests with `node --test tests/grading.test.js`.
