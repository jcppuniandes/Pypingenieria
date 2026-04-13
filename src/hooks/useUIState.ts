import { useState } from 'react';
import { AcademicReference, FeedbackItem } from '../types';

export function useUIState() {
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isPapersLibraryOpen, setIsPapersLibraryOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);
  const [isJuryModalOpen, setIsJuryModalOpen] = useState(false);
  const [isCitationModalOpen, setIsCitationModalOpen] = useState(false);
  const [isRiskModalOpen, setIsRiskModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isCallSummariesModalOpen, setIsCallSummariesModalOpen] = useState(false);
  const [isSummaryModalOpen, setIsSummaryModalOpen] = useState(false);
  const [isSourceChatOpen, setIsSourceChatOpen] = useState(false);
  const [isRewriteModalOpen, setIsRewriteModalOpen] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [isAuditMode, setIsAuditMode] = useState(false);
  const [isEditingContent, setIsEditingContent] = useState(false);

  return {
    isLibraryOpen, setIsLibraryOpen,
    isPapersLibraryOpen, setIsPapersLibraryOpen,
    isFeedbackOpen, setIsFeedbackOpen,
    isConfirmClearOpen, setIsConfirmClearOpen,
    isJuryModalOpen, setIsJuryModalOpen,
    isCitationModalOpen, setIsCitationModalOpen,
    isRiskModalOpen, setIsRiskModalOpen,
    isHelpModalOpen, setIsHelpModalOpen,
    isCallSummariesModalOpen, setIsCallSummariesModalOpen,
    isSummaryModalOpen, setIsSummaryModalOpen,
    isSourceChatOpen, setIsSourceChatOpen,
    isRewriteModalOpen, setIsRewriteModalOpen,
    showDiff, setShowDiff,
    isAuditMode, setIsAuditMode,
    isEditingContent, setIsEditingContent
  };
}
