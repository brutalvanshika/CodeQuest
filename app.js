// ============================================
// APP STATE & INITIALIZATION
// ============================================

let pyodide = null;
let currentChallenge = null;
let userProgress = JSON.parse(localStorage.getItem('codequest_progress')) || {
    completedChallenges: [],
    xp: 0,
    streak: 0,
    badges: 0,
    lastActive: null
};

let codeEditor = null;

// ============================================
// INITIALIZE APP
// ============================================

document.addEventListener('DOMContentLoaded', async () => {
    console.log('🎮 CodeQuest initializing...');

    // Initialize CodeMirror
    initializeEditor();

    // Load Pyodide
    await initializePyodide();

    // Load challenges
    renderChallenges();

    // Update UI
    updateStatsDisplay();

    // Setup event listeners
    setupEventListeners();

    // Load first challenge
    if (challenges.length > 0) {
        loadChallenge(challenges[0]);
    }

    console.log('✅ CodeQuest ready!');
});

// ============================================
// PYODIDE INITIALIZATION
// ============================================

async function initializePyodide() {
    try {
        addTerminalLine('⏳ Loading Python environment...', 'terminal-line');
        pyodide = await loadPyodide();
        addTerminalLine('✅ Python ready! You can now run code.', 'terminal-success');
    } catch (error) {
        addTerminalLine('❌ Error loading Python environment: ' + error.message, 'terminal-error');
        console.error('Pyodide initialization error:', error);
    }
}

// ============================================
// CODE EDITOR
// ============================================

function initializeEditor() {
    const textarea = document.getElementById('code-editor');
    codeEditor = CodeMirror.fromTextArea(textarea, {
        mode: 'python',
        theme: 'dracula',
        lineNumbers: true,
        indentUnit: 4,
        indentWithTabs: false,
        lineWrapping: true,
        autoCloseBrackets: true,
        matchBrackets: true,
        extraKeys: {
            'Ctrl-Enter': runCode,
            'Cmd-Enter': runCode,
            'Enter': handleEnterKey,
            ':': handleColonKey
        }
    });

    // Enable smart auto-completion
    setupAutoCompletion();

    // Enable real-time indentation checking
    setupIndentationChecker();
}

// ============================================
// AUTO-COMPLETION FEATURES
// ============================================

function setupAutoCompletion() {
    // Auto-completion for quotes and brackets is already enabled via autoCloseBrackets
    // Add custom handlers for better Python experience

    codeEditor.on('inputRead', function(cm, change) {
        // Don't show hints if we're just deleting or if it's a paste
        if (change.origin === '+delete' || change.origin === 'paste') return;

        const cursor = cm.getCursor();
        const token = cm.getTokenAt(cursor);
        const line = cm.getLine(cursor.line);

        // Auto-add colon completion hint
        if (change.text[0] && change.text[0].match(/[a-z]/i)) {
            const currentWord = token.string;
            const pythonKeywords = ['def', 'class', 'if', 'elif', 'else', 'for', 'while', 'try', 'except', 'finally', 'with'];

            // Visual hint that colon is needed after keywords
            if (pythonKeywords.includes(currentWord)) {
                // This is just a visual cue, actual colon insertion happens on key press
            }
        }
    });
}

function handleColonKey(cm) {
    const cursor = cm.getCursor();
    const line = cm.getLine(cursor.line);
    const trimmedLine = line.trim();

    // Python keywords that typically need colons
    const colonKeywords = ['def', 'class', 'if', 'elif', 'else', 'for', 'while', 'try', 'except', 'finally', 'with'];

    // Check if line starts with a keyword
    const startsWithKeyword = colonKeywords.some(keyword =>
        trimmedLine.startsWith(keyword + ' ') || trimmedLine === keyword
    );

    // Insert colon
    cm.replaceSelection(':');

    // If it's a keyword line and doesn't already end with colon, helpful feedback
    if (startsWithKeyword && !line.includes(':')) {
        // Show a subtle hint
        setTimeout(() => {
            const currentLine = cm.getLine(cursor.line);
            if (currentLine.trim().endsWith(':')) {
                showEditorHint('✓ Colon added - press Enter to create indented block', 'success');
            }
        }, 50);
    }

    return CodeMirror.Pass;
}

function handleEnterKey(cm) {
    const cursor = cm.getCursor();
    const line = cm.getLine(cursor.line);
    const trimmedLine = line.trim();

    // Check if previous line ends with colon (Python block starter)
    if (trimmedLine.endsWith(':')) {
        // CodeMirror will auto-indent, just pass through
        return CodeMirror.Pass;
    }

    return CodeMirror.Pass;
}

// ============================================
// INDENTATION ERROR DETECTION
// ============================================

let indentationCheckTimeout = null;

function setupIndentationChecker() {
    codeEditor.on('change', function(cm) {
        // Debounce the indentation check
        clearTimeout(indentationCheckTimeout);
        indentationCheckTimeout = setTimeout(() => {
            checkIndentation(cm);
        }, 500); // Check 500ms after user stops typing
    });
}

function checkIndentation(cm) {
    const code = cm.getValue();
    const lines = code.split('\n');
    const issues = [];

    let expectedIndent = 0;
    let blockStack = []; // Track block depth

    lines.forEach((line, lineNum) => {
        const trimmedLine = line.trim();

        // Skip empty lines and comments
        if (trimmedLine === '' || trimmedLine.startsWith('#')) {
            return;
        }

        const currentIndent = line.search(/\S/);
        const indentLevel = currentIndent === -1 ? 0 : currentIndent;

        // Check if line ends with colon (starts a block)
        const startsBlock = trimmedLine.endsWith(':');

        // Check if line is a block-ending keyword
        const isBlockEnder = ['return', 'break', 'continue', 'pass'].some(kw =>
            trimmedLine.startsWith(kw)
        );

        // Dedent keywords (elif, else, except, finally)
        const isDedent = ['elif', 'else', 'except', 'finally'].some(kw =>
            trimmedLine.startsWith(kw)
        );

        // Check for indentation issues
        if (blockStack.length > 0) {
            const expectedLevel = blockStack[blockStack.length - 1];

            if (isDedent) {
                // Dedent should match previous block level
                if (blockStack.length > 1 && indentLevel !== blockStack[blockStack.length - 2]) {
                    issues.push({
                        line: lineNum,
                        message: `Indentation error: '${trimmedLine.split(' ')[0]}' should align with previous block`,
                        severity: 'warning'
                    });
                }
            } else if (indentLevel < expectedLevel && !isBlockEnder) {
                // Unexpected dedent
                if (indentLevel % 4 !== 0) {
                    issues.push({
                        line: lineNum,
                        message: 'Indentation error: inconsistent indent (use 4 spaces)',
                        severity: 'error'
                    });
                }
            }
        }

        // Mixed tabs and spaces check
        if (line.match(/^\t+/) && line.match(/^ +/)) {
            issues.push({
                line: lineNum,
                message: 'Indentation error: mixed tabs and spaces',
                severity: 'error'
            });
        }

        // Not multiple of 4 spaces (Python convention)
        if (indentLevel > 0 && indentLevel % 4 !== 0) {
            issues.push({
                line: lineNum,
                message: 'Indentation warning: Python convention is 4 spaces per level',
                severity: 'warning'
            });
        }

        // Update block stack
        if (startsBlock) {
            blockStack.push(indentLevel + 4);
        } else if (isDedent) {
            blockStack.pop();
            blockStack.push(indentLevel + 4);
        } else if (isBlockEnder && blockStack.length > 0) {
            // Don't pop on block enders
        } else if (indentLevel < expectedIndent && blockStack.length > 0) {
            // Dedented, pop blocks
            while (blockStack.length > 0 && blockStack[blockStack.length - 1] > indentLevel) {
                blockStack.pop();
            }
        }
    });

    // Display indentation issues
    displayIndentationIssues(cm, issues);
}

function displayIndentationIssues(cm, issues) {
    // Clear previous markers
    cm.clearGutter('indentation-errors');

    if (issues.length === 0) {
        // No issues - clear any existing warnings
        const warningDiv = document.getElementById('indentation-warning');
        if (warningDiv) {
            warningDiv.remove();
        }
        return;
    }

    // Add gutter markers for issues
    issues.forEach(issue => {
        const marker = document.createElement('div');
        marker.className = issue.severity === 'error' ? 'indent-error-marker' : 'indent-warning-marker';
        marker.innerHTML = issue.severity === 'error' ? '⚠️' : '⚡';
        marker.title = issue.message;
        marker.style.cursor = 'help';

        // This would need gutter support - instead show in terminal
    });

    // Show summary message
    const errorCount = issues.filter(i => i.severity === 'error').length;
    const warningCount = issues.filter(i => i.severity === 'warning').length;

    if (errorCount > 0 || warningCount > 0) {
        showEditorHint(
            `${errorCount > 0 ? `${errorCount} indentation error(s)` : ''} ${warningCount > 0 ? `${warningCount} warning(s)` : ''}`.trim(),
            errorCount > 0 ? 'error' : 'warning',
            issues
        );
    }
}

function showEditorHint(message, type = 'info', details = null) {
    // Remove existing hint
    const existingHint = document.getElementById('editor-hint');
    if (existingHint) {
        existingHint.remove();
    }

    // Create new hint
    const hint = document.createElement('div');
    hint.id = 'editor-hint';
    hint.className = `editor-hint editor-hint-${type}`;

    const icon = type === 'error' ? '⚠️' : type === 'warning' ? '⚡' : type === 'success' ? '✓' : 'ℹ️';
    hint.innerHTML = `<span class="hint-icon">${icon}</span> <span class="hint-text">${message}</span>`;

    // Add details if provided
    if (details && details.length > 0) {
        const detailsList = document.createElement('ul');
        detailsList.className = 'hint-details';
        details.slice(0, 3).forEach(detail => { // Show max 3 issues
            const li = document.createElement('li');
            li.textContent = `Line ${detail.line + 1}: ${detail.message}`;
            detailsList.appendChild(li);
        });
        hint.appendChild(detailsList);

        if (details.length > 3) {
            const more = document.createElement('div');
            more.className = 'hint-more';
            more.textContent = `...and ${details.length - 3} more`;
            hint.appendChild(more);
        }
    }

    // Insert hint above editor
    const editorContainer = document.querySelector('.editor-container');
    editorContainer.insertBefore(hint, editorContainer.firstChild);

    // Auto-hide success messages
    if (type === 'success') {
        setTimeout(() => {
            hint.style.opacity = '0';
            setTimeout(() => hint.remove(), 300);
        }, 3000);
    }
}

// ============================================
// CHALLENGE RENDERING
// ============================================

function renderChallenges(filter = 'all', searchTerm = '') {
    const challengeList = document.getElementById('challenge-list');
    challengeList.innerHTML = '';

    let filteredChallenges = challenges;

    // Apply difficulty filter
    if (filter !== 'all') {
        filteredChallenges = filteredChallenges.filter(c => c.difficulty === filter);
    }

    // Apply search filter
    if (searchTerm) {
        filteredChallenges = filteredChallenges.filter(c =>
            c.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            c.description.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }

    filteredChallenges.forEach((challenge, index) => {
        const isCompleted = userProgress.completedChallenges.includes(challenge.id);
        const isLocked = challenge.id > 1 && !userProgress.completedChallenges.includes(challenge.id - 1);

        const challengeItem = document.createElement('div');
        challengeItem.className = `challenge-item ${isCompleted ? 'completed' : ''} ${isLocked ? 'locked' : ''}`;
        if (currentChallenge && currentChallenge.id === challenge.id) {
            challengeItem.classList.add('active');
        }

        challengeItem.innerHTML = `
            <div class="challenge-item-header">
                <span class="challenge-item-number">#${challenge.id}</span>
                <span class="challenge-item-difficulty difficulty-${challenge.difficulty}">
                    ${challenge.difficulty}
                </span>
            </div>
            <div class="challenge-item-title">${challenge.title}</div>
            <div class="challenge-item-desc">${challenge.description.substring(0, 60)}...</div>
        `;

        if (!isLocked) {
            challengeItem.addEventListener('click', () => loadChallenge(challenge));
        }

        challengeList.appendChild(challengeItem);
    });
}

// ============================================
// LOAD CHALLENGE
// ============================================

function loadChallenge(challenge) {
    currentChallenge = challenge;

    // Update UI
    document.getElementById('challenge-number').textContent = `Quest #${challenge.id}`;
    document.getElementById('challenge-title').textContent = challenge.title;
    document.getElementById('challenge-description').innerHTML = `
        <p>${challenge.description}</p>
        ${challenge.hints.length > 0 ? `
            <div style="margin-top: 15px;">
                <strong>💡 Hints:</strong>
                <ul style="margin-top: 10px; padding-left: 20px;">
                    ${challenge.hints.map(hint => `<li>${hint}</li>`).join('')}
                </ul>
            </div>
        ` : ''}
    `;

    // Update difficulty badge
    const difficultyBadge = document.getElementById('difficulty-badge');
    difficultyBadge.textContent = challenge.difficulty;
    difficultyBadge.className = `difficulty-badge difficulty-${challenge.difficulty}`;

    // Update keywords
    const keywordsContainer = document.getElementById('keywords');
    keywordsContainer.innerHTML = challenge.keywords.map(kw =>
        `<span class="keyword">${kw}</span>`
    ).join('');

    // Load starter code
    codeEditor.setValue(challenge.starterCode);

    // Clear terminal
    clearTerminal();
    addTerminalLine(`📝 Challenge loaded: ${challenge.title}`, 'terminal-line');
    addTerminalLine('Write your code and click Run to test it!', 'terminal-line');

    // Update sidebar active state
    renderChallenges();
}

// ============================================
// RUN CODE
// ============================================

async function runCode() {
    if (!pyodide) {
        addTerminalLine('❌ Python environment not loaded yet. Please wait...', 'terminal-error');
        return;
    }

    // Add running state to button
    const runBtn = document.getElementById('run-code');
    const originalText = runBtn.innerHTML;
    runBtn.classList.add('running');
    runBtn.innerHTML = '⚡ Running...';

    clearTerminal();
    addTerminalLine('▶️ Running your code...', 'terminal-line');

    const code = codeEditor.getValue();

    try {
        // Capture stdout
        pyodide.setStdout({
            batched: (output) => {
                addTerminalLine(output, 'terminal-line');
            }
        });

        pyodide.setStderr({
            batched: (output) => {
                addTerminalLine(output, 'terminal-error');
            }
        });

        // Run the code
        await pyodide.runPythonAsync(code);

        addTerminalLine('✅ Code executed successfully!', 'terminal-success');

    } catch (error) {
        addTerminalLine('❌ Error:', 'terminal-error');
        addTerminalLine(error.message, 'terminal-error');
    } finally {
        // Remove running state
        runBtn.classList.remove('running');
        runBtn.innerHTML = originalText;
    }
}

// ============================================
// TERMINAL FUNCTIONS
// ============================================

function addTerminalLine(text, className = 'terminal-line') {
    const terminal = document.getElementById('terminal');
    const line = document.createElement('div');
    line.className = className;
    line.textContent = text;
    terminal.appendChild(line);
    terminal.scrollTop = terminal.scrollHeight;
}

function clearTerminal() {
    document.getElementById('terminal').innerHTML = '';
}

// ============================================
// SUBMIT SOLUTION
// ============================================

async function submitSolution() {
    if (!currentChallenge) {
        addTerminalLine('❌ No challenge selected!', 'terminal-error');
        return;
    }

    const code = codeEditor.getValue();

    // Check if code contains required concepts
    const missingConcepts = currentChallenge.checkConcepts.filter(concept =>
        !code.includes(concept)
    );

    if (missingConcepts.length > 0) {
        addTerminalLine('⚠️ Your solution might be missing some concepts:', 'terminal-error');
        missingConcepts.forEach(concept => {
            addTerminalLine(`  - ${concept}`, 'terminal-error');
        });
        addTerminalLine('Try using the suggested keywords!', 'terminal-line');
        return;
    }

    // Run the code first
    await runCode();

    // Mark as completed
    if (!userProgress.completedChallenges.includes(currentChallenge.id)) {
        userProgress.completedChallenges.push(currentChallenge.id);
        userProgress.xp += currentChallenge.xpReward;

        // Check for badge milestones
        const oldBadgeCount = userProgress.badges;
        userProgress.badges = Math.floor(userProgress.completedChallenges.length / 10);

        // Update streak
        const today = new Date().toDateString();
        if (userProgress.lastActive !== today) {
            userProgress.streak += 1;
            userProgress.lastActive = today;
        }

        saveProgress();
        updateStatsDisplay();
        renderChallenges();

        // Show success modal
        showSuccessModal(currentChallenge.xpReward);
    } else {
        addTerminalLine('✅ You already completed this challenge!', 'terminal-success');
    }
}

// ============================================
// SUCCESS MODAL
// ============================================

function showSuccessModal(xpEarned) {
    const modal = document.getElementById('success-modal');
    document.getElementById('xp-earned').textContent = xpEarned;
    modal.classList.add('active');

    // Confetti effect (simple emoji animation)
    createConfetti();
}

function createConfetti() {
    const confettiEmojis = ['🎉', '✨', '⭐', '🎊', '🏆', '💫'];
    for (let i = 0; i < 20; i++) {
        setTimeout(() => {
            const confetti = document.createElement('div');
            confetti.textContent = confettiEmojis[Math.floor(Math.random() * confettiEmojis.length)];
            confetti.style.position = 'fixed';
            confetti.style.left = Math.random() * window.innerWidth + 'px';
            confetti.style.top = '-50px';
            confetti.style.fontSize = '30px';
            confetti.style.zIndex = '9999';
            confetti.style.pointerEvents = 'none';
            document.body.appendChild(confetti);

            let pos = -50;
            const fall = setInterval(() => {
                pos += 5;
                confetti.style.top = pos + 'px';
                confetti.style.transform = `rotate(${pos}deg)`;

                if (pos > window.innerHeight) {
                    clearInterval(fall);
                    confetti.remove();
                }
            }, 20);
        }, i * 100);
    }
}

// ============================================
// AI BUDDY
// ============================================

function showAIBuddy() {
    const modal = document.getElementById('ai-buddy-modal');
    modal.classList.add('active');
}

function sendBuddyMessage() {
    const input = document.getElementById('buddy-input');
    const message = input.value.trim();

    if (!message) return;

    // Add user message
    const chat = document.getElementById('buddy-chat');
    const userMsg = document.createElement('div');
    userMsg.className = 'buddy-message user-message';
    userMsg.innerHTML = `
        <div class="buddy-avatar">👤</div>
        <div class="message-bubble">${message}</div>
    `;
    chat.appendChild(userMsg);

    // Clear input
    input.value = '';

    // Generate AI response (simple logic for demo)
    setTimeout(() => {
        const response = generateBuddyResponse(message);
        const aiMsg = document.createElement('div');
        aiMsg.className = 'buddy-message';
        aiMsg.innerHTML = `
            <div class="buddy-avatar">🤖</div>
            <div class="message-bubble">${response}</div>
        `;
        chat.appendChild(aiMsg);
        chat.scrollTop = chat.scrollHeight;
    }, 500);

    chat.scrollTop = chat.scrollHeight;
}

function generateBuddyResponse(message) {
    const lowerMsg = message.toLowerCase();

    if (lowerMsg.includes('hint') || lowerMsg.includes('help') || lowerMsg.includes('stuck')) {
        if (currentChallenge) {
            return `For "${currentChallenge.title}", try focusing on: ${currentChallenge.keywords.slice(0, 2).join(', ')}. ${currentChallenge.hints[0] || 'Take it step by step!'} 💡`;
        }
        return "I'm here to help! Can you tell me which challenge you're working on? 🤔";
    }

    if (lowerMsg.includes('loop') || lowerMsg.includes('for')) {
        return "Loops are great for repeating actions! Use 'for' loops when you know how many times to iterate, and 'while' loops when you need to loop until a condition is met. 🔄";
    }

    if (lowerMsg.includes('list')) {
        return "Lists in Python are super versatile! You can create them with [], add items with .append(), and access elements with [index]. Don't forget, Python uses 0-based indexing! 📝";
    }

    if (lowerMsg.includes('function') || lowerMsg.includes('def')) {
        return "Functions help you organize code! Use 'def function_name():' to define one. Don't forget to use 'return' if you want to send a value back! 🎯";
    }

    if (lowerMsg.includes('error')) {
        return "Errors are learning opportunities! Read the error message carefully - it usually tells you what went wrong and where. Common issues: indentation, typos, or using undefined variables. 🔍";
    }

    return "Great question! Remember to check the hints and keywords for this challenge. You can also try breaking the problem into smaller steps. You've got this! 💪";
}

// ============================================
// THEME SWITCHING
// ============================================

function setupThemeSwitcher() {
    const themeBtns = document.querySelectorAll('.theme-btn');
    themeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const theme = btn.getAttribute('data-theme');

            // Add transition effect
            document.body.style.transition = 'all 0.3s ease';
            document.body.className = `theme-${theme}`;

            // Update active button
            themeBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Update CodeMirror theme with smooth transition
            if (codeEditor) {
                if (theme === 'dark') {
                    codeEditor.setOption('theme', 'dracula');
                } else if (theme === 'light') {
                    codeEditor.setOption('theme', 'default');
                } else if (theme === 'pink') {
                    // Use a lighter theme for pink mode
                    codeEditor.setOption('theme', 'material');
                }
            }

            // Save preference
            localStorage.setItem('codequest_theme', theme);

            // Show theme change notification
            showEditorHint(`🎨 Theme changed to ${theme} mode`, 'success');
        });
    });

    // Load saved theme
    const savedTheme = localStorage.getItem('codequest_theme') || 'dark';
    document.body.className = `theme-${savedTheme}`;
    const savedThemeBtn = document.querySelector(`[data-theme="${savedTheme}"]`);
    if (savedThemeBtn) {
        savedThemeBtn.classList.add('active');
    }

    // Apply theme to editor on load
    if (codeEditor) {
        if (savedTheme === 'dark') {
            codeEditor.setOption('theme', 'dracula');
        } else if (savedTheme === 'light') {
            codeEditor.setOption('theme', 'default');
        } else if (savedTheme === 'pink') {
            codeEditor.setOption('theme', 'material');
        }
    }
}

// ============================================
// EVENT LISTENERS
// ============================================

function setupEventListeners() {
    // Run code button
    document.getElementById('run-code').addEventListener('click', runCode);

    // Submit solution button
    document.getElementById('submit-solution').addEventListener('click', submitSolution);

    // Reset code button
    document.getElementById('reset-code').addEventListener('click', () => {
        if (currentChallenge) {
            codeEditor.setValue(currentChallenge.starterCode);
            addTerminalLine('🔄 Code reset to starter template', 'terminal-line');
        }
    });

    // Clear terminal button
    document.getElementById('clear-output').addEventListener('click', clearTerminal);

    // AI Buddy
    document.getElementById('ai-buddy-btn').addEventListener('click', showAIBuddy);
    document.getElementById('close-buddy').addEventListener('click', () => {
        document.getElementById('ai-buddy-modal').classList.remove('active');
    });
    document.getElementById('send-buddy').addEventListener('click', sendBuddyMessage);
    document.getElementById('buddy-input').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendBuddyMessage();
    });

    // Success modal
    document.getElementById('close-success').addEventListener('click', () => {
        document.getElementById('success-modal').classList.remove('active');
    });

    document.getElementById('next-challenge').addEventListener('click', () => {
        document.getElementById('success-modal').classList.remove('active');
        const nextChallenge = challenges.find(c => c.id === currentChallenge.id + 1);
        if (nextChallenge) {
            loadChallenge(nextChallenge);
        }
    });

    // Search
    document.getElementById('search').addEventListener('input', (e) => {
        const filterTab = document.querySelector('.filter-tab.active');
        const filter = filterTab ? filterTab.getAttribute('data-filter') : 'all';
        renderChallenges(filter, e.target.value);
    });

    // Filter tabs
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const filter = tab.getAttribute('data-filter');
            const searchTerm = document.getElementById('search').value;
            renderChallenges(filter, searchTerm);
        });
    });

    // Theme switcher
    setupThemeSwitcher();

    // Close modals on outside click
    window.addEventListener('click', (e) => {
        if (e.target.classList.contains('modal')) {
            e.target.classList.remove('active');
        }
    });
}

// ============================================
// PROGRESS MANAGEMENT
// ============================================

function saveProgress() {
    localStorage.setItem('codequest_progress', JSON.stringify(userProgress));
}

function updateStatsDisplay() {
    document.getElementById('streak').textContent = userProgress.streak;
    document.getElementById('xp').textContent = userProgress.xp + ' XP';
    document.getElementById('badges').textContent = userProgress.badges;
    document.getElementById('completed-count').textContent = userProgress.completedChallenges.length;
}

// ============================================
// UTILITY FUNCTIONS
// ============================================

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    // Ctrl/Cmd + Enter to run code
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runCode();
    }
});

console.log('🚀 CodeQuest loaded! Ready for adventure!');
