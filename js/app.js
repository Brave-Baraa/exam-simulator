const AI_PROMPT_TEMPLATE = `Convert the following exam questions into a valid JSON object matching this exact schema. Return ONLY raw JSON with no markdown code fences or extra text.

{
  "title": "Exam Title",
  "durationMinutes": 120,
  "questions": [
    {
      "question": "Question text here?",
      "options": [
        "Option A text",
        "Option B text",
        "Option C text",
        "Option D text"
      ],
      "answer": 0,
      "explanation": "Brief explanation of why this answer is correct."
    }
  ]
}

Rules:
- "answer" must be the 0-based index of the correct option (0 = A, 1 = B, 2 = C, 3 = D).
- Keep all questions and options accurate to the source text.
- If no explanation is provided, generate a short, clear one.

Source Questions:
[PASTE YOUR QUESTIONS HERE]`;

const elements = {
    activeExamBadge: document.getElementById("active-exam-badge"),
    timerBox: document.getElementById("timer-box"),
    timerDisplay: document.getElementById("timer-display"),
    fullscreenBtn: document.getElementById("fullscreen-btn"),
    exitExamBtn: document.getElementById("exit-exam-btn"),

    homeView: document.getElementById("home-view"),
    examView: document.getElementById("exam-view"),
    resultsView: document.getElementById("results-view"),

    subjectsTabs: document.getElementById("subjects-tabs"),
    modelsGrid: document.getElementById("models-grid"),
    jsonFileInput: document.getElementById("json-file-input"),
    uploadJsonBtn: document.getElementById("upload-json-btn"),
    copyPromptBtn: document.getElementById("copy-prompt-btn"),

    questionCounter: document.getElementById("question-counter"),
    questionStatusBadge: document.getElementById("question-status-badge"),
    questionText: document.getElementById("question-text"),
    optionsContainer: document.getElementById("options-container"),
    prevBtn: document.getElementById("prev-btn"),
    nextBtn: document.getElementById("next-btn"),
    saveNextBtn: document.getElementById("save-next-btn"),

    countSaved: document.getElementById("count-saved"),
    countUnsaved: document.getElementById("count-unsaved"),
    countEmpty: document.getElementById("count-empty"),
    questionMapGrid: document.getElementById("question-map-grid"),
    submitExamBtn: document.getElementById("submit-exam-btn"),

    resultsTitle: document.getElementById("results-title"),
    resScore: document.getElementById("res-score"),
    resPercent: document.getElementById("res-percent"),
    resCorrect: document.getElementById("res-correct"),
    resWrong: document.getElementById("res-wrong"),
    retakeExamBtn: document.getElementById("retake-exam-btn"),
    backHomeBtn: document.getElementById("back-home-btn"),
    reviewContainer: document.getElementById("review-container"),

    submitModal: document.getElementById("submit-modal"),
    submitModalMessage: document.getElementById("submit-modal-message"),
    cancelSubmitBtn: document.getElementById("cancel-submit-btn"),
    confirmSubmitBtn: document.getElementById("confirm-submit-btn"),
    toast: document.getElementById("toast")
};

const state = {
    subjects: [],
    activeSubjectId: null,
    lastLaunchConfig: null,
    examTitle: "",
    questions: [],
    draftAnswers: [],
    savedAnswers: [],
    currentIndex: 0,
    remainingSeconds: 0,
    timerInterval: null,
    toastTimeout: null
};

function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.remove("hidden");
    clearTimeout(state.toastTimeout);
    state.toastTimeout = setTimeout(() => {
        elements.toast.classList.add("hidden");
    }, 3000);
}

function switchView(viewName) {
    const viewMap = {
        home: elements.homeView,
        exam: elements.examView,
        results: elements.resultsView
    };

    Object.entries(viewMap).forEach(([key, el]) => {
        if (key === viewName) {
            el.classList.remove("hidden");
            el.classList.add("active");
        } else {
            el.classList.add("hidden");
            el.classList.remove("active");
        }
    });

    const isExam = viewName === "exam";
    elements.timerBox.classList.toggle("hidden", !isExam);
    elements.exitExamBtn.classList.toggle("hidden", !isExam);
    elements.activeExamBadge.classList.toggle("hidden", viewName === "home");
}

function shuffleArray(list) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function normalizeAnswerIndex(rawAnswer, optionsLength) {
    if (typeof rawAnswer === "number" && Number.isInteger(rawAnswer)) {
        return rawAnswer >= 0 && rawAnswer < optionsLength ? rawAnswer : 0;
    }
    if (typeof rawAnswer === "string") {
        const trimmed = rawAnswer.trim().toUpperCase();
        const letters = ["A", "B", "C", "D", "E", "F"];
        const letterIdx = letters.indexOf(trimmed);
        if (letterIdx !== -1 && letterIdx < optionsLength) {
            return letterIdx;
        }
        const parsed = parseInt(trimmed, 10);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed < optionsLength) {
            return parsed;
        }
    }
    return 0;
}

function normalizeQuestions(rawData) {
    const rawList = Array.isArray(rawData) ? rawData : rawData?.questions;
    if (!Array.isArray(rawList)) {
        throw new Error("Invalid JSON format: missing 'questions' array.");
    }

    const cleaned = rawList
        .filter((item) => item && typeof item.question === "string" && Array.isArray(item.options) && item.options.length >= 2)
        .map((item) => ({
            question: item.question.trim(),
            options: item.options.map((opt) => String(opt)),
            answer: normalizeAnswerIndex(item.answer, item.options.length),
            explanation: typeof item.explanation === "string" ? item.explanation.trim() : ""
        }));

    if (cleaned.length === 0) {
        throw new Error("No valid questions found in this file.");
    }

    return cleaned;
}

async function fetchJsonFile(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) {
        throw new Error(`Could not load ${path}`);
    }
    return response.json();
}

async function loadSubjects() {
    try {
        const data = await fetchJsonFile("data/subjects.json");
        if (!Array.isArray(data) || data.length === 0) {
            throw new Error("No subjects configured.");
        }
        state.subjects = data;
        state.activeSubjectId = data[0].id;
        renderSubjectsTabs();
        renderModelsGrid();
    } catch (error) {
        elements.modelsGrid.innerHTML = "";
        const card = document.createElement("div");
        card.className = "model-card";
        const msg = document.createElement("p");
        msg.className = "model-desc";
        msg.textContent = "Could not load data/subjects.json. Make sure you run the project using Live Server and that subjects.json exists.";
        card.appendChild(msg);
        elements.modelsGrid.appendChild(card);
    }
}

function renderSubjectsTabs() {
    elements.subjectsTabs.innerHTML = "";

    state.subjects.forEach((subject) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "subject-tab" + (subject.id === state.activeSubjectId ? " active" : "");
        btn.textContent = subject.name;
        btn.addEventListener("click", () => {
            state.activeSubjectId = subject.id;
            renderSubjectsTabs();
            renderModelsGrid();
        });
        elements.subjectsTabs.appendChild(btn);
    });
}

function renderModelsGrid() {
    elements.modelsGrid.innerHTML = "";
    const subject = state.subjects.find((s) => s.id === state.activeSubjectId);
    if (!subject) return;

    subject.models.forEach((model) => {
        const card = document.createElement("div");
        card.className = "model-card";

        const top = document.createElement("div");
        top.className = "model-card-top";

        const tag = document.createElement("span");
        tag.className = "model-tag";
        if (model.type === "mixed") {
            tag.classList.add("tag-mixed");
        } else if (model.tag && model.tag.toLowerCase().includes("ai")) {
            tag.classList.add("tag-ai");
        }
        tag.textContent = model.tag || "Exam";

        const title = document.createElement("h3");
        title.className = "model-title";
        title.textContent = model.title;

        const desc = document.createElement("p");
        desc.className = "model-desc";
        desc.textContent = model.description || "";

        top.append(tag, title, desc);

        const bottom = document.createElement("div");
        const meta = document.createElement("div");
        meta.className = "model-meta";

        const durationSpan = document.createElement("span");
        durationSpan.textContent = `Duration: ${model.durationMinutes || 120} min`;

        const countSpan = document.createElement("span");
        countSpan.textContent = model.type === "mixed"
            ? `${model.count || 30} Random Qs`
            : (model.questionCountLabel || "Full Model");

        meta.append(durationSpan, countSpan);

        const startBtn = document.createElement("button");
        startBtn.type = "button";
        startBtn.className = "btn btn-primary btn-block";
        startBtn.style.marginTop = "0.85rem";
        startBtn.textContent = "Start Exam";
        startBtn.addEventListener("click", () => launchModel(subject.name, model));

        bottom.append(meta, startBtn);
        card.append(top, bottom);
        elements.modelsGrid.appendChild(card);
    });
}

async function launchModel(subjectName, model) {
    try {
        let questions = [];

        if (model.type === "mixed") {
            const sources = Array.isArray(model.sources) ? model.sources : [];
            const results = await Promise.allSettled(sources.map((file) => fetchJsonFile(file)));
            const pool = [];
            const seenQuestions = new Set();

            results.forEach((res) => {
                if (res.status === "fulfilled") {
                    try {
                        const parsed = normalizeQuestions(res.value);
                        parsed.forEach((q) => {
                            const key = q.question.toLowerCase();
                            if (!seenQuestions.has(key)) {
                                seenQuestions.add(key);
                                pool.push(q);
                            }
                        });
                    } catch (_) {}
                }
            });

            if (pool.length === 0) {
                throw new Error("No question files available for the mixed bank yet.");
            }

            const limit = model.count || 30;
            questions = shuffleArray(pool).slice(0, Math.min(limit, pool.length));
        } else {
            const raw = await fetchJsonFile(model.file);
            questions = normalizeQuestions(raw);
            if (model.shuffle === true) {
                questions = shuffleArray(questions);
            }
        }

        state.lastLaunchConfig = { kind: "model", subjectName, model };
        startExam(`${subjectName} — ${model.title}`, questions, model.durationMinutes || 120);
    } catch (error) {
        showToast(error.message || "Failed to load exam data.");
    }
}

function startExam(title, questions, durationMinutes) {
    stopTimer();
    state.examTitle = title;
    state.questions = questions;
    state.draftAnswers = new Array(questions.length).fill(null);
    state.savedAnswers = new Array(questions.length).fill(null);
    state.currentIndex = 0;
    state.remainingSeconds = Math.max(1, durationMinutes) * 60;

    elements.activeExamBadge.textContent = title;
    elements.timerBox.classList.remove("timer-warning");

    switchView("exam");
    renderCurrentQuestion();
    renderQuestionMap();
    startTimer();
}

function getQuestionStatus(index) {
    const draft = state.draftAnswers[index];
    const saved = state.savedAnswers[index];
    if (draft !== null && draft === saved) {
        return "saved";
    }
    if (draft !== null && draft !== saved) {
        return "unsaved";
    }
    return "empty";
}

function renderCurrentQuestion() {
    const index = state.currentIndex;
    const total = state.questions.length;
    const q = state.questions[index];
    const status = getQuestionStatus(index);
    const currentDraft = state.draftAnswers[index];

    elements.questionCounter.textContent = `Question ${index + 1} of ${total}`;
    elements.questionText.textContent = q.question;

    elements.questionStatusBadge.className = "status-badge";
    if (status === "saved") {
        elements.questionStatusBadge.classList.add("status-saved");
        elements.questionStatusBadge.textContent = "Saved";
    } else if (status === "unsaved") {
        elements.questionStatusBadge.classList.add("status-unsaved");
        elements.questionStatusBadge.textContent = "Unsaved";
    } else {
        elements.questionStatusBadge.classList.add("status-empty");
        elements.questionStatusBadge.textContent = "Not Answered";
    }

    elements.optionsContainer.innerHTML = "";
    const letters = ["A", "B", "C", "D", "E", "F"];

    q.options.forEach((optText, optIndex) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "option-card";

        if (currentDraft === optIndex) {
            btn.classList.add("selected");
            btn.classList.add(status === "saved" ? "is-saved" : "is-unsaved");
        }

        const letterSpan = document.createElement("span");
        letterSpan.className = "option-letter";
        letterSpan.textContent = letters[optIndex] || String(optIndex + 1);

        const textSpan = document.createElement("span");
        textSpan.className = "option-text";
        textSpan.textContent = optText;

        btn.append(letterSpan, textSpan);
        btn.addEventListener("click", () => selectOption(optIndex));
        elements.optionsContainer.appendChild(btn);
    });

    elements.prevBtn.disabled = index === 0;
    elements.nextBtn.disabled = index === total - 1;
    elements.saveNextBtn.textContent = index === total - 1 ? "Save Answer" : "Save & Next";
}

function selectOption(optionIndex) {
    state.draftAnswers[state.currentIndex] = optionIndex;
    renderCurrentQuestion();
    renderQuestionMap();
}

function handleSaveAndNext() {
    const index = state.currentIndex;
    if (state.draftAnswers[index] === null) {
        showToast("Select an option before clicking Save.");
        return;
    }

    state.savedAnswers[index] = state.draftAnswers[index];

    if (index < state.questions.length - 1) {
        state.currentIndex += 1;
    } else {
        showToast("Answer saved. Click Submit Exam when ready.");
    }

    renderCurrentQuestion();
    renderQuestionMap();
}

function goToQuestion(index) {
    if (index < 0 || index >= state.questions.length) return;
    state.currentIndex = index;
    renderCurrentQuestion();
    renderQuestionMap();
}

function renderQuestionMap() {
    elements.questionMapGrid.innerHTML = "";
    let savedCount = 0;
    let unsavedCount = 0;
    let emptyCount = 0;

    state.questions.forEach((_, idx) => {
        const status = getQuestionStatus(idx);
        if (status === "saved") savedCount += 1;
        else if (status === "unsaved") unsavedCount += 1;
        else emptyCount += 1;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "map-btn";
        btn.textContent = String(idx + 1);

        if (status === "saved") btn.classList.add("saved");
        else if (status === "unsaved") btn.classList.add("unsaved");

        if (idx === state.currentIndex) btn.classList.add("current");

        btn.addEventListener("click", () => goToQuestion(idx));
        elements.questionMapGrid.appendChild(btn);
    });

    elements.countSaved.textContent = String(savedCount);
    elements.countUnsaved.textContent = String(unsavedCount);
    elements.countEmpty.textContent = String(emptyCount);
}

function formatTime(totalSeconds) {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return [hrs, mins, secs].map((val) => String(val).padStart(2, "0")).join(":");
}

function startTimer() {
    elements.timerDisplay.textContent = formatTime(state.remainingSeconds);
    state.timerInterval = setInterval(() => {
        state.remainingSeconds -= 1;
        if (state.remainingSeconds <= 300) {
            elements.timerBox.classList.add("timer-warning");
        }
        if (state.remainingSeconds <= 0) {
            elements.timerDisplay.textContent = "00:00:00";
            stopTimer();
            showToast("Time is up! Submitting exam automatically.");
            submitExam();
            return;
        }
        elements.timerDisplay.textContent = formatTime(state.remainingSeconds);
    }, 1000);
}

function stopTimer() {
    if (state.timerInterval) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
    }
}

function openSubmitModal() {
    let savedCount = 0;
    let unsavedCount = 0;
    let emptyCount = 0;

    state.questions.forEach((_, idx) => {
        const status = getQuestionStatus(idx);
        if (status === "saved") savedCount += 1;
        else if (status === "unsaved") unsavedCount += 1;
        else emptyCount += 1;
    });

    let msg = `Saved answers: ${savedCount} of ${state.questions.length}\n`;
    if (unsavedCount > 0) {
        msg += `Unsaved answers (will NOT be counted): ${unsavedCount}\n`;
    }
    if (emptyCount > 0) {
        msg += `Unanswered questions: ${emptyCount}\n`;
    }
    msg += "\nAre you sure you want to submit the exam?";

    elements.submitModalMessage.textContent = msg;
    elements.submitModal.classList.remove("hidden");
}

function closeSubmitModal() {
    elements.submitModal.classList.add("hidden");
}

function submitExam() {
    closeSubmitModal();
    stopTimer();

    const total = state.questions.length;
    let correctCount = 0;

    elements.reviewContainer.innerHTML = "";
    const letters = ["A", "B", "C", "D", "E", "F"];

    state.questions.forEach((q, idx) => {
        const saved = state.savedAnswers[idx];
        const draft = state.draftAnswers[idx];
        const isCorrect = saved !== null && saved === q.answer;
        const wasUnsaved = saved === null && draft !== null;

        if (isCorrect) {
            correctCount += 1;
        }

        const card = document.createElement("div");
        card.className = "review-card " + (isCorrect ? "correct" : "wrong");

        const header = document.createElement("div");
        header.className = "review-header";

        const qNum = document.createElement("span");
        qNum.className = "review-q-num";
        qNum.textContent = `Question ${idx + 1}`;

        const badge = document.createElement("span");
        badge.className = "review-badge";
        if (isCorrect) {
            badge.classList.add("badge-correct");
            badge.textContent = "Correct";
        } else if (wasUnsaved) {
            badge.classList.add("badge-unsaved");
            badge.textContent = "Unsaved (Not Counted)";
        } else if (saved === null) {
            badge.classList.add("badge-wrong");
            badge.textContent = "Unanswered";
        } else {
            badge.classList.add("badge-wrong");
            badge.textContent = "Wrong";
        }

        header.append(qNum, badge);

        const qText = document.createElement("div");
        qText.className = "review-question";
        qText.textContent = q.question;

        const optsWrap = document.createElement("div");
        optsWrap.className = "review-options";

        q.options.forEach((opt, optIdx) => {
            const optDiv = document.createElement("div");
            optDiv.className = "review-option";
            let label = `${letters[optIdx] || optIdx + 1}. ${opt}`;

            if (optIdx === q.answer) {
                optDiv.classList.add("is-correct");
                label += "  [Correct Answer]";
            }
            if (saved === optIdx && saved !== q.answer) {
                optDiv.classList.add("is-wrong");
                label += "  [Your Saved Answer]";
            } else if (wasUnsaved && draft === optIdx) {
                label += "  [Selected But Not Saved]";
            }

            optDiv.textContent = label;
            optsWrap.appendChild(optDiv);
        });

        card.append(header, qText, optsWrap);

        if (q.explanation) {
            const expDiv = document.createElement("div");
            expDiv.className = "review-explanation";
            const strong = document.createElement("strong");
            strong.textContent = "Explanation: ";
            expDiv.append(strong, document.createTextNode(q.explanation));
            card.appendChild(expDiv);
        }

        elements.reviewContainer.appendChild(card);
    });

    const wrongCount = total - correctCount;
    const percent = total > 0 ? Math.round((correctCount / total) * 100) : 0;

    elements.resultsTitle.textContent = `Results — ${state.examTitle}`;
    elements.resScore.textContent = `${correctCount} / ${total}`;
    elements.resPercent.textContent = `${percent}%`;
    elements.resCorrect.textContent = String(correctCount);
    elements.resWrong.textContent = String(wrongCount);

    switchView("results");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function handleJsonUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const parsed = JSON.parse(e.target.result);
            const questions = normalizeQuestions(parsed);
            const title = (parsed && typeof parsed.title === "string" && parsed.title.trim())
                ? parsed.title.trim()
                : file.name.replace(/\.json$/i, "");
            const duration = (parsed && typeof parsed.durationMinutes === "number" && parsed.durationMinutes > 0)
                ? parsed.durationMinutes
                : 120;

            state.lastLaunchConfig = {
                kind: "custom",
                title,
                questions,
                duration
            };
            startExam(`Custom — ${title}`, questions, duration);
        } catch (error) {
            showToast(error.message || "Invalid JSON file.");
        } finally {
            elements.jsonFileInput.value = "";
        }
    };
    reader.readAsText(file);
}

async function copyAiPrompt() {
    try {
        await navigator.clipboard.writeText(AI_PROMPT_TEMPLATE);
        showToast("AI Prompt copied to clipboard!");
    } catch (_) {
        const temp = document.createElement("textarea");
        temp.value = AI_PROMPT_TEMPLATE;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
        showToast("AI Prompt copied to clipboard!");
    }
}

function toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {
            showToast("Fullscreen mode is blocked by your browser.");
        });
    } else {
        document.exitFullscreen().catch(() => {});
    }
}

document.addEventListener("fullscreenchange", () => {
    elements.fullscreenBtn.textContent = document.fullscreenElement ? "Exit Fullscreen" : "Fullscreen";
});

elements.fullscreenBtn.addEventListener("click", toggleFullscreen);

elements.exitExamBtn.addEventListener("click", () => {
    if (confirm("Are you sure you want to exit the exam? Your progress will be lost.")) {
        stopTimer();
        switchView("home");
    }
});

elements.prevBtn.addEventListener("click", () => goToQuestion(state.currentIndex - 1));
elements.nextBtn.addEventListener("click", () => goToQuestion(state.currentIndex + 1));
elements.saveNextBtn.addEventListener("click", handleSaveAndNext);

elements.submitExamBtn.addEventListener("click", openSubmitModal);
elements.cancelSubmitBtn.addEventListener("click", closeSubmitModal);
elements.confirmSubmitBtn.addEventListener("click", submitExam);

elements.retakeExamBtn.addEventListener("click", () => {
    if (!state.lastLaunchConfig) {
        switchView("home");
        return;
    }
    if (state.lastLaunchConfig.kind === "model") {
        launchModel(state.lastLaunchConfig.subjectName, state.lastLaunchConfig.model);
    } else {
        startExam(
            `Custom — ${state.lastLaunchConfig.title}`,
            state.lastLaunchConfig.questions,
            state.lastLaunchConfig.duration
        );
    }
});

elements.backHomeBtn.addEventListener("click", () => {
    stopTimer();
    switchView("home");
});

elements.uploadJsonBtn.addEventListener("click", () => elements.jsonFileInput.click());
elements.jsonFileInput.addEventListener("change", handleJsonUpload);
elements.copyPromptBtn.addEventListener("click", copyAiPrompt);

loadSubjects();