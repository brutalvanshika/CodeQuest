# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

CodeQuest is a gamified Python learning platform that runs entirely in the browser. It features 50 progressive Python challenges organized into three difficulty tiers (basic, intermediate, advanced), with an interactive code editor, real-time Python execution via Pyodide, and gamification elements (XP, streaks, badges).

## Architecture

### Core Components

1. **[index.html](index.html)** - Main HTML structure
   - CodeMirror-based code editor with Python syntax highlighting
   - Terminal output display
   - Challenge sidebar with filtering/search
   - Modal dialogs (AI Buddy, success notifications)
   - Theme switcher (light, dark, pink)

2. **[app.js](app.js)** - Application logic and state management
   - Pyodide initialization for in-browser Python execution
   - CodeMirror editor setup with Python-specific features (auto-indentation, syntax checking)
   - User progress tracking (localStorage-based persistence)
   - Challenge rendering and filtering
   - Real-time indentation error detection (lines 168-358)
   - Theme management

3. **[challenges.js](challenges.js)** - Challenge data
   - Array of 50 challenge objects
   - Each challenge includes: id, title, difficulty, description, hints, keywords, starterCode, xpReward, checkConcepts
   - Three tiers: basic (1-20), intermediate (21-31), advanced (32-50)

4. **[styles.css](styles.css)** - Theming and styling
   - CSS custom properties for three themes (light, dark, pink)
   - Responsive layout with sidebar and workspace

### Key Technical Details

**Python Execution**:
- Uses Pyodide v0.23.4 (loaded from CDN) to run Python in browser
- Code execution in [app.js:461-505](app.js#L461-L505)
- Captures stdout/stderr and displays in terminal

**Code Editor**:
- CodeMirror 5.65.2 with Python mode
- Custom key handlers for colon completion and auto-indentation
- Real-time indentation checking with visual feedback (debounced 500ms)
- Themes: dracula (dark), default (light), material (pink)

**State Management**:
- User progress stored in localStorage as `codequest_progress`
- Tracks: completedChallenges (array), xp (number), streak (number), badges (number), lastActive (date)
- Progressive challenge unlocking (must complete challenge N to unlock N+1)

**Challenge System**:
- Validation checks for required concepts (e.g., must include "for" loop if challenge requires it)
- Doesn't validate actual output - relies on concept presence in code
- XP rewards: 20-50 for basic, 40-60 for intermediate, 60-100 for advanced

**AI Buddy**:
- Simple keyword-based chatbot (not connected to real AI)
- Provides hints based on current challenge and user questions
- Implementation in [app.js:626-693](app.js#L626-L693)

## Development

**Running the Project**:
Simply open [index.html](index.html) in a web browser. No build process or server required.

**Testing**:
No automated tests. Manual testing required.

**Adding New Challenges**:
Add challenge object to the `challenges` array in [challenges.js](challenges.js). Follow existing structure with all required fields.

**Modifying Themes**:
CSS custom properties defined in [styles.css](styles.css) lines 5-47. Theme switching logic in [app.js:699-751](app.js#L699-L751).

## Dependencies

External CDN resources:
- CodeMirror 5.65.2 (editor)
- Pyodide v0.23.4 (Python runtime)

All dependencies loaded via CDN - no package manager or build tool.

## Important Notes

- Progressive challenge system enforces linear progression (locked challenges appear grayed out)
- Indentation checker uses 4-space convention and warns about mixed tabs/spaces
- Terminal output clears on each run (not persistent across executions)
- User progress persists via localStorage (browser-specific, not synced)
- No backend - purely client-side application
