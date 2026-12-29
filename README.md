
# ConceptIQ 🧠

### AI-Powered Personalized Learning Platform

ConceptIQ is an AI-driven personalized learning platform designed to transform how students learn, practice, and evaluate their understanding. By combining AI-generated assessments, misconception diagnosis, and adaptive learning workflows, ConceptIQ moves beyond traditional one-size-fits-all learning experiences to create a more personalized approach to education.

**Shortlisted for Google DeepMind & Google Cloud's Gemini 4 Sprint.**

---

## 🚀 Overview

Traditional learning platforms often provide the same learning materials and assessments to every student, regardless of their individual understanding or learning gaps.

ConceptIQ addresses this limitation by using generative AI to evaluate a learner's understanding, identify knowledge gaps and misconceptions, and adapt subsequent learning experiences accordingly.

Instead of simply measuring whether an answer is right or wrong, ConceptIQ aims to understand *why* a learner is struggling and use those insights to guide their next learning steps.

## ✨ Key Features

- **Flexible Learning Input:** Start a learning session using text-based inputs or uploaded learning materials.
- **AI-Generated Assessments:** Generate contextualized assessments based on the learner's chosen subject and learning material.
- **Knowledge Gap Identification:** Analyze assessment responses to identify areas where the learner needs improvement.
- **Misconception Diagnosis:** Identify potential conceptual misunderstandings rather than relying solely on correctness scores.
- **Adaptive Learning:** Adjust subsequent learning experiences based on identified knowledge gaps and misconceptions.
- **Personalized Reassessment:** Generate follow-up assessments to evaluate understanding and track learning progress.
- **Persistent Data Storage:** Use Firestore to maintain learning-session data and support continuity across sessions.

## 🏗️ System Architecture

ConceptIQ follows a full-stack architecture with a React-based frontend, a Node.js backend, Gemini-powered AI services, and Firestore for persistence.

### Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, TypeScript, Express |
| AI Integration | Google Gemini API |
| Database | Firebase Firestore |
| Cloud Infrastructure | Google Cloud, Cloud Run |
| Build | Vite, esbuild |
| Package Management | Bun |

### Application Flow

1. **Learning Input:** The learner provides a topic or uploads relevant learning material.
2. **Assessment Generation:** The backend communicates with Gemini to generate contextualized assessment questions.
3. **Response Evaluation:** Learner responses are analyzed to identify knowledge gaps and misconceptions.
4. **Adaptive Learning:** The adaptive learning workflow uses assessment insights to personalize subsequent learning activities.
5. **Persistence:** Relevant learning-session information is stored in Firestore for continuity.

## 🧰 Getting Started

### Prerequisites

- Node.js 22 or compatible runtime
- Bun package manager
- Google Gemini API key
- Firebase project with Firestore configured

### Installation

Clone the repository:

```bash
git clone https://github.com/Krishnam15/ConceptIQ.git
cd ConceptIQ
```

Install dependencies:

```bash
bun install
```

### Environment Configuration

Create a `.env` file in the project root using `.env.example` as a reference.

Configure the following environment variables:

```env
PORT=3000
NODE_ENV=development
GEMINI_API_KEY=your_gemini_api_key
FIREBASE_PROJECT_ID=your_firebase_project_id
FIRESTORE_DATABASE_ID=your_firestore_database_id
APP_URL=http://localhost:3000
```

Keep all API keys and credentials private. Never commit your actual `.env` file to the repository.

### Build

Build the frontend and backend:

```bash
bun run build
```

### Run

Start the compiled backend:

```bash
node dist-server/server.js
```

Refer to the project configuration and environment setup for the appropriate development workflow.

## ☁️ Deployment

ConceptIQ is designed with Google Cloud Run as its target containerized deployment environment.

The application uses Firestore for persistent data storage and keeps Gemini API credentials on the server side rather than exposing them through the frontend.

## 🎯 What Makes ConceptIQ Different?

ConceptIQ focuses on the learning process rather than just assessment outcomes.

By combining assessment generation, knowledge-gap identification, misconception diagnosis, and adaptive reassessment, the platform aims to create a continuous feedback loop between evaluating understanding and improving it.

The broader objective is to make learning more personalized, responsive, and effective.

## 🏆 Recognition

Shortlisted for **Google DeepMind & Google Cloud's Gemini 4 Sprint**, where ConceptIQ was developed and presented as an AI-powered personalized learning solution.

## 🔮 Future Scope

- More granular learner performance analytics.
- Enhanced personalization based on historical learning patterns.
- Expanded subject and content-format support.
- Deeper progress tracking and learning insights.
- Improved evaluation and adaptation strategies.

## 👨‍💻 Author

**Krishnam Agarwal**

- GitHub: [@Krishnam15](https://github.com/Krishnam15)
- LinkedIn: [Krishnam Agarwal](https://www.linkedin.com/in/krishnam-agarwal/)

---

*Built with the vision of making learning more adaptive, personalized, and meaningful.*
