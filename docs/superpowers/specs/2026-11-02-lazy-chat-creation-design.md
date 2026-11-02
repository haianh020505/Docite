# Lazy Chat Session Creation Design

## Intent & Why
Currently, when a user clicks "Cuộc trò chuyện mới", frontend eagerly calls `POST /v1/chat/sessions`, immediately creating an empty chat session in the database with title "Cuộc trò chuyện mới" and 0 messages. If the user does not send any messages and reloads the page or navigates away, that empty chat remains permanently in the database and sidebar.
The goal is to switch to a lazy creation (draft) pattern: when clicking "Cuộc trò chuyện mới", no session is created in the database until the user sends their first message. If they reload without sending anything, no empty session will persist.

## Goals & Non-goals
- **Goals**:
  - Clicking "Cuộc trò chuyện mới" puts the UI into a draft state (`selectedId = null`) without firing `POST /v1/chat/sessions`.
  - While in draft state (`selectedId === null`), the chat window shows the welcome state and keeps the `ChatInput` visible and interactive.
  - When the user sends a message while in draft state, `backendCreateChatSession()` is called lazily, followed by `backendSendMessage()`, inserting the new session into the state and setting `selectedId`.
  - If the user reloads before sending a message, no session was ever stored on the backend, so no empty chat appears.
- **Non-goals**:
  - Changing database schemas or altering RAG answering logic.
  - Deleting historical sessions created previously unless filtered out.

## Approaches Considered
1. **Lazy Creation / Draft Session (Selected)**:
   - Delay API creation until the first question is submitted.
   - Simplest, follows modern AI chat UX (ChatGPT/Claude), zero junk in database.
2. **Backend cleanup / filtering**:
   - Create eagerly, filter or delete sessions with 0 messages. Unnecessary complexity and network overhead.

## Key Changes
- File: `apps/web/src/pages/ChatPage.tsx`
  - Update `onNewChat` to clear `selectedId` (set to `null`) and reset local input/error states without calling `backendCreateChatSession()`.
  - In `handleSendQuestion`:
    - If `selectedId === null`: call `backendCreateChatSession()`, send question via `backendSendMessage(created.id, question)`, prepend to `sessions`, and set `selectedId`.
    - If `selectedId !== null`: existing behavior.
  - In JSX layout:
    - When `selected === null`: render a welcome state with prompt suggestions or placeholder, along with the `ChatInput` and footer.

