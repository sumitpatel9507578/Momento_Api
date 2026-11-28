const noteModel = require("../models/noteModel");

async function getNotes(req, res) {
  try {
    const notes = await noteModel.getNotes();
    return res.status(200).json({
      success: true,
      message: "Notes fetched successfully",
      data: notes,
      notes: notes,
    });
  } catch (error) {
    console.error("getNotes error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch notes",
      data: [],
      notes: [],
    });
  }
}

async function createNote(req, res) {
  try {
    const noteText = req.body.noteText || req.body.note_text || req.body.text || req.body.note || req.body.content || "";
    const musicTrack = req.body.musicTrack || req.body.music_track || null;

    if (!noteText.trim()) {
      return res.status(400).json({
        success: false,
        message: "Note text is required",
      });
    }

    const note = await noteModel.createNote(req.user.id, noteText.trim(), musicTrack);

    return res.status(201).json({
      success: true,
      message: "Note created successfully",
      data: note,
      note: note,
    });
  } catch (error) {
    console.error("createNote error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create note",
    });
  }
}

async function deleteNote(req, res) {
  try {
    const noteId = req.params.noteId || req.params.id;
    const success = await noteModel.deleteNote(req.user.id, noteId);
    return res.status(200).json({
      success,
      message: success ? "Note deleted" : "Note not found",
    });
  } catch (error) {
    console.error("deleteNote error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete note",
    });
  }
}

module.exports = {
  getNotes,
  createNote,
  deleteNote,
};
