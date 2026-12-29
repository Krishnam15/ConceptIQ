
# ConceptIQ 🧠

### AI-Powered Personalized Learning Platform

ConceptIQ is an AI-driven personalized learning platform designed to transform how students learn, practice, and evaluate their understanding. By combining AI-generated assessments, misconception diagnosis, and adaptive learning workflows, ConceptIQ moves beyond traditional one-size-fits-all learning experiences to create a more personalized approach to education.

**Shortlisted for Google DeepMind & Google Cloud's Gemini 4 Sprint.**

---

## 🚀 Overview

Traditional learning platforms often provide the same learning materials and assessments to every student, regardless of their individual understanding or learning gaps.

ConceptIQ addresses this limitation by leveraging Google's Gemini models to evaluate a learner's understanding, identify knowledge gaps and misconceptions, and adapt subsequent learning experiences accordingly.

Instead of simply measuring whether an answer is right or wrong, ConceptIQ aims to understand *why* a learner is struggling and use those insights to guide their next learning steps.

## ✨ Key Features

- **Flexible Learning Input:** Start learning sessions using text-based inputs or uploaded learning materials.
- **AI-Generated Assessments:** Generate contextualized assessments based on the learner's chosen subject and learning material.
- **Knowledge Gap Identification:** Analyze assessment responses to identify areas where the learner needs improvement.
- **Misconception Diagnosis:** Identify potential conceptual misunderstandings rather than relying solely on correctness scores.
- **Adaptive Learning:** Personalize subsequent learning activities based on identified knowledge gaps and misconceptions.
- **Personalized Reassessment:** Generate follow-up assessments to evaluate conceptual understanding.
- **Learning Progress:** Support a continuous feedback loop between assessment, evaluation, and adaptive learning.

## 🏗️ System Architecture

ConceptIQ follows a full-stack architecture consisting of a React-based frontend, a Node.js and Express backend, Gemini-powered AI services, and Google Cloud deployment infrastructure.

### Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Backend | Node.js 22, Express.js, TypeScript |
| AI Integration | Google Gemini API, @google/genai |
| Database Integration | Firebase / Firestore configuration |
| Cloud Infrastructure | Google Cloud, Cloud Run |
| Build Tools | Vite, TypeScript, esbuild |
| Containerization | Docker |
| Package Management | npm |

### Application Workflow

1. **Learning Input:** The learner provides a topic or uploads relevant learning material.
2. **Assessment Generation:** The backend communicates with Gemini to generate contextualized assessment questions.
3. **Response Evaluation:** Learner responses are analyzed to identify knowledge gaps and potential misconceptions.
4. **Adaptive Learning:** Assessment insights guide subsequent learning activities and reassessment.
5. **Data Management:** Learning-session information is managed through the application's data layer.

## 🧰 Getting Started

### Prerequisites

- Node.js 22 or compatible runtime
- npm
- Google Gemini API key

### Installation

Clone the repository:

```bash
git clone https://github.com/Krishnam15/ConceptIQ.git
cd ConceptIQ
```

Install dependencies:

```bash
npm install
```

### Environment Configuration

Create a `.env` file in the project root using `.env.example` as a reference.

Configure the following environment variables:

```env
PORT=3000
NODE_ENV=development

APP_URL=""

GEMINI_API_KEY=""

RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=20

GOOGLE_CLOUD_PROJECT=""
FIRESTORE_DATABASE_ID=""
```

**Important:**
- Keep API keys and credentials private.
- Never commit your actual `.env` file.
- Gemini API credentials must remain server-side.
- For Google Cloud deployment, use Secret Manager to provide the Gemini API key.
- Use Application Default Credentials (ADC) through the attached Google Cloud service account for Google Cloud services.

### Development

Start the development server:

```bash
npm run dev
```

### Build

Build the frontend and backend:

```bash
npm run build
```

### Production

Start the compiled production server:

```bash
npm run start:prod
```

### Linting

Run TypeScript checks:

```bash
npm run lint
```

## ☁️ Deployment

ConceptIQ is designed for containerized deployment using **Google Cloud Run**.

The deployment architecture includes:

- Docker-based application packaging.
- Google Cloud Run for container execution.
- Secret Manager for securely injecting Gemini API credentials.
- Google Cloud Application Default Credentials for accessing supported Google Cloud services.

The backend is configured to serve the built frontend and handle production startup and graceful shutdown.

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
- Enhanced persistent learner profiles and learning history.

## 👨‍💻 Author

**Krishnam Agarwal**

- GitHub: [@Krishnam15](https://github.com/Krishnam15)
- LinkedIn: [Krishnam Agarwal](https://www.linkedin.com/in/krishnam-agarwal/)

---

*Built with the vision of making learning more adaptive, personalized, and meaningful.*
