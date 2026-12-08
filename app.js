
/* =========================================
   CALLING ASSISTANT TEST - COMPLETE APP.JS
   ========================================= */

// 1. SUPABASE CONFIGURATION
const CFG = window.TEST_CONFIG || {};

const supabaseUrl = (CFG.supabaseUrl || "").trim();
const supabaseKey = (CFG.supabaseAnonKey || "").trim();

const configured =
  supabaseUrl.startsWith("https://") &&
  supabaseKey.length > 20 &&
  !supabaseKey.includes("PASTE_") &&
  !supabaseKey.includes("YOUR-");

const db = configured
  ? window.supabase.createClient(supabaseUrl, supabaseKey)
  : null;

// 2. GLOBAL VARIABLES
const $ = id => document.getElementById(id);

let questions = [];
let candidate = null;
let deadline = 0;
let tick = null;

let recordings = {};
let recorders = {};
let streams = {};

// 3. SCREEN FUNCTIONS
function show(id) {
  const el = $(id);
  if (el) el.classList.remove("hidden");
}

function hide(id) {
  const el = $(id);
  if (el) el.classList.add("hidden");
}

function message(id, text) {
  if ($(id)) $(id).textContent = text;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// 4. CONFIGURATION CHECK
function configCheck() {
  if (!configured || !db) {
    message(
      "setupMsg",
      "Configuration error: Please check config.js and Supabase settings."
    );

    if ($("startBtn")) $("startBtn").disabled = true;
    if ($("loginBtn")) $("loginBtn").disabled = true;
    return false;
  }

  return true;
}

// 5. LOAD ACTIVE QUESTIONS
async function loadQuestions() {
  const { data, error } = await db
    .from("questions")
    .select("*")
    .eq("active", true)
    .order("position");

  if (error) throw error;

  return data || [];
}

// 6. ASSISTANT START TEST
if ($("startBtn")) {
  $("startBtn").onclick = async () => {
    const name = $("candidateName").value.trim();
    const code = $("inviteCode").value.trim();

    if (!name || !code) {
      message("setupMsg", "Please enter your name and invitation code.");
      return;
    }

    if (!configCheck()) return;

    $("startBtn").disabled = true;
    message("setupMsg", "Loading test questions...");

    try {
      questions = await loadQuestions();

      if (!questions.length) {
        throw new Error("No test questions have been published yet.");
      }

      candidate = {
        name: name,
        code: code
      };

      deadline = Date.now() + 30 * 60 * 1000;

      message("welcome", "Welcome, " + name);

      hide("setup");
      show("test");

      renderQuestions();
      startTimer();

    } catch (error) {
      message("setupMsg", error.message || "Could not load test.");
      $("startBtn").disabled = false;
    }
  };
}

// 7. RENDER QUESTIONS
function renderQuestions() {
  const root = $("questions");
  root.innerHTML = "";

  questions.forEach((q, i) => {
    const el = document.createElement("article");
    el.className = "question";

    const marks = q.max_marks
      ? ` · ${q.max_marks} MARKS`
      : "";

    el.innerHTML = `
      <div class="qnum">
        QUESTION ${i + 1} · ${esc(String(q.type).toUpperCase())}${marks}
      </div>
      <h3>${esc(q.question)}</h3>
    `;

    // MCQ, TRUE/FALSE AND MULTIPLE CHOICE
    if (["mcq", "tf", "multi"].includes(q.type)) {
      (q.options || []).forEach((option, j) => {
        const label = document.createElement("label");
        label.className = "choice";

        const inputType =
          q.type === "multi" ? "checkbox" : "radio";

        label.innerHTML = `
          <input
            type="${inputType}"
            name="q_${q.id}"
            value="${j}"
          >
          <span>${String.fromCharCode(65 + j)}. ${esc(option)}</span>
        `;

        el.append(label);
      });

      if (q.type === "multi") {
        const note = document.createElement("p");
        note.className = "muted small";
        note.textContent = "Select all correct options.";
        el.append(note);
      }

    } else {
      // WRITTEN ANSWER
      const textarea = document.createElement("textarea");
      textarea.name = "q_" + q.id;
      textarea.placeholder = "Type your answer here...";
      textarea.rows = 5;
      el.append(textarea);

      // VOICE RECORDING
      const voice = document.createElement("div");
      voice.className = "voicebox";

      voice.innerHTML = `
        <p class="muted small">
          Or record your answer using your microphone.
        </p>
        <button type="button" class="secondary startrec">
          Start recording
        </button>
        <button type="button" class="secondary stoprec" disabled>
          Stop recording
        </button>
        <p class="recording status">No voice recording yet</p>
        <audio class="audio hidden" controls></audio>
      `;

      el.append(voice);

      const start = voice.querySelector(".startrec");
      const stop = voice.querySelector(".stoprec");
      const status = voice.querySelector(".status");
      const audio = voice.querySelector("audio");

      start.onclick = async () => {
        try {
          if (!navigator.mediaDevices?.getUserMedia ||
              !window.MediaRecorder) {
            throw new Error("Voice recording is not supported.");
          }

          const stream =
            await navigator.mediaDevices.getUserMedia({ audio: true });

          streams[q.id] = stream;

          let mime = "";

          if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
            mime = "audio/webm;codecs=opus";
          } else if (MediaRecorder.isTypeSupported("audio/webm")) {
            mime = "audio/webm";
          }

          const recorder = mime
            ? new MediaRecorder(stream, { mimeType: mime })
            : new MediaRecorder(stream);

          recorders[q.id] = recorder;

          const chunks = [];

          recorder.ondataavailable = event => {
            if (event.data.size) chunks.push(event.data);
          };

          recorder.onstop = () => {
            const blob = new Blob(chunks, {
              type: recorder.mimeType || "audio/webm"
            });

            recordings[q.id] = blob;

            audio.src = URL.createObjectURL(blob);
            audio.classList.remove("hidden");

            status.textContent = "Recording ready";

            stream.getTracks().forEach(track => track.stop());
            start.disabled = false;
            stop.disabled = true;
          };

          recorder.start();

          status.textContent = "● Recording...";
          start.disabled = true;
          stop.disabled = false;

        } catch (error) {
          status.textContent =
            error.message || "Microphone permission denied.";
        }
      };

      stop.onclick = () => {
        const recorder = recorders[q.id];

        if (recorder && recorder.state === "recording") {
          recorder.stop();
        }
      };
    }

    root.append(el);
  });
}

// 8. TEST TIMER
function startTimer() {
  const update = () => {
    const left = Math.max(0, deadline - Date.now());

    const minutes = Math.floor(left / 60000);
    const seconds = Math.floor((left % 60000) / 1000);

    $("timer").textContent =
      String(minutes).padStart(2, "0") +
      ":" +
      String(seconds).padStart(2, "0");

    $("progressBar").style.width =
      (100 * (1 - left / 1800000)) + "%";

    if (left <= 0) {
      clearInterval(tick);
      submitTest(true);
    }
  };

  update();
  tick = setInterval(update, 250);
}

// 9. SUBMIT BUTTON
if ($("answerForm")) {
  $("answerForm").onsubmit = event => {
    event.preventDefault();
    submitTest(false);
  };
}

// 10. SUBMIT ANSWERS AND AUDIO
async function submitTest(autoSubmit) {
  if (!candidate || !db) return;

  const button = document.querySelector(".submit");

  if (button) button.disabled = true;

  clearInterval(tick);

  try {
    // Stop active recordings
    const activeRecorders = Object.values(recorders)
      .filter(r => r.state === "recording");

    const stopped = activeRecorders.map(recorder =>
      new Promise(resolve => {
        recorder.addEventListener("stop", resolve, { once: true });
        recorder.stop();
      })
    );

    await Promise.all(stopped);

    const submissionId = crypto.randomUUID();

    // SAVE SUBMISSION
    const { error: submissionError } = await db
      .from("submissions")
      .insert({
        id: submissionId,
        candidate_name: candidate.name,
        invitation_code: candidate.code,
        submitted_at: new Date().toISOString(),
        auto_submitted: autoSubmit
      });

    if (submissionError) throw submissionError;

    // SAVE EACH ANSWER
    for (const q of questions) {
      let answer = "";

      if (q.type === "mcq" || q.type === "tf") {
        answer =
          document.querySelector(
            `input[name="q_${q.id}"]:checked`
          )?.value ?? "";

      } else if (q.type === "multi") {
        answer = Array.from(
          document.querySelectorAll(
            `input[name="q_${q.id}"]:checked`
          )
        ).map(input => input.value).join(",");

      } else {
        answer =
          document.querySelector(
            `[name="q_${q.id}"]`
          )?.value ?? "";
      }

      let audioPath = null;

      // UPLOAD AUDIO
      if (recordings[q.id]) {
        const path =
          `${submissionId}/${q.id}-${Date.now()}.webm`;

        const { error: uploadError } = await db.storage
          .from("test-audio")
          .upload(path, recordings[q.id], {
            contentType: recordings[q.id].type || "audio/webm"
          });

        if (uploadError) throw uploadError;

        audioPath = path;
      }

      // SAVE ANSWER
      const { error: answerError } = await db
        .from("answers")
        .insert({
          submission_id: submissionId,
          question_id: q.id,
          answer_text: answer,
          audio_path: audioPath
        });

      if (answerError) throw answerError;
    }

    candidate = null;

    hide("test");
    show("done");

    message(
      "doneMsg",
      autoSubmit
        ? "Time ended. Your test was automatically submitted."
        : "Your test was submitted successfully."
    );

  } catch (error) {
    if (button) button.disabled = false;

    alert(
      "Submission failed: " +
      (error.message || "Please contact the admin.")
    );
  }
}

// 11. ADMIN LOGIN
if ($("loginBtn")) {
  $("loginBtn").onclick = async () => {
    if (!db) {
      message("loginMsg", "Supabase configuration error.");
      return;
    }

    const email = $("adminEmail").value.trim();
    const password = $("adminPassword").value;

    if (!email || !password) {
      message("loginMsg", "Enter admin email and password.");
      return;
    }

    $("loginBtn").disabled = true;
    message("loginMsg", "Signing in...");

    try {
      const { error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      hide("adminLogin");
      show("admin");

      await loadSubmissions();

    } catch (error) {
      message("loginMsg", error.message || "Login failed.");
    } finally {
      $("loginBtn").disabled = false;
    }
  };
}

// 12. ADMIN LOGOUT
if ($("logoutBtn")) {
  $("logoutBtn").onclick = async () => {
    if (db) await db.auth.signOut();

    hide("admin");
    show("adminLogin");
  };
}

// 13. LOAD ADMIN SUBMISSIONS
async function loadSubmissions() {
  if (!db) return;

  const root = $("submissions");
  root.textContent = "Loading submissions...";

  const { data, error } = await db
    .from("submissions")
    .select("*, answers(*, questions(question, type, options, max_marks, position))")
    .order("submitted_at", { ascending: false });

  if (error) {
    root.textContent = error.message;
    return;
  }

  root.innerHTML = "";

  (data || []).forEach(submission => {
    const card = document.createElement("article");
    card.className = "submission";

    card.innerHTML = `
      <h3>
        ${esc(submission.candidate_name)}
        <span class="muted">· ${esc(submission.invitation_code)}</span>
      </h3>
      <p class="muted small">
        ${new Date(submission.submitted_at).toLocaleString()}
        · ${submission.auto_submitted ? "Auto-submitted" : "Submitted"}
      </p>
    `;

    (submission.answers || [])
      .sort((a, b) =>
        (a.questions?.position || 0) -
        (b.questions?.position || 0)
      )
      .forEach((answer, i) => {
        const detail = document.createElement("div");
        detail.className = "answer";

        const q = answer.questions;

        detail.innerHTML = `
          <strong>
            Q${i + 1}. ${esc(q?.question || "Question")}
            (${q?.max_marks ?? ""} marks)
          </strong>
          <p>
            ${esc(formatAnswer(answer.answer_text, q)) || "No typed answer"}
          </p>
        `;

        if (answer.audio_path) {
          const audio = document.createElement("audio");
          audio.controls = true;
          audio.className = "audio";

          db.storage
            .from("test-audio")
            .createSignedUrl(answer.audio_path, 3600)
            .then(({ data, error }) => {
              if (!error && data?.signedUrl) {
                audio.src = data.signedUrl;
              }
            });

          detail.append(audio);
        }

        card.append(detail);
      });

    // MARKS AND PUBLISH
    const marks = document.createElement("div");
    marks.className = "markrow";

    marks.innerHTML = `
      <label>
        Total marks (out of 100)
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          value="${submission.marks ?? ""}"
          class="marks"
        >
      </label>
      <button class="secondary publish">
        Publish result
      </button>
    `;

    marks.querySelector(".publish").onclick = async () => {
      const value = Number(marks.querySelector(".marks").value);

      if (!Number.isFinite(value) || value < 0 || value > 100) {
        alert("Enter marks between 0 and 100.");
        return;
      }

      const { error } = await db
        .from("submissions")
        .update({
          marks: value,
          result_published: true
        })
        .eq("id", submission.id);

      if (error) {
        alert(error.message);
      } else {
        alert("Result published successfully.");
      }
    };

    card.append(marks);
    root.append(card);
  });

  if (!data || data.length === 0) {
    root.textContent = "No submissions yet.";
  }
}

// 14. FORMAT ANSWERS
function formatAnswer(value, question) {
  if (!question) return value || "";

  if (question.type === "multi" && value) {
    return value.split(",").map(v => {
      const index = Number(v);
      return `${String.fromCharCode(65 + index)}. ${question.options?.[index] || ""}`;
    }).join(" | ");
  }

  if (
    (question.type === "mcq" || question.type === "tf") &&
    value !== ""
  ) {
    const index = Number(value);

    return `${String.fromCharCode(65 + index)}. ${question.options?.[index] || ""}`;
  }

  return value || "";
}

// 15. OPEN ADMIN LOGIN USING #admin
if (location.hash === "#admin") {
  hide("setup");
  show("adminLogin");
}

// 16. INITIALIZE
configCheck();
