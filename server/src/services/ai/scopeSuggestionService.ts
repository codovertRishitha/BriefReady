import { generateQuestionsAndScope } from './questionsAndScopeService';
import {
  DependencyImpactItem,
  GeneratedScopeItem,
  RequirementAnalysisResult,
} from './types';

export async function generateScopeSuggestions(
  originalRequest: string,
  analysis: RequirementAnalysisResult,
  dependencies: DependencyImpactItem[] = []
): Promise<GeneratedScopeItem[]> {
  const result = await generateQuestionsAndScope(originalRequest, analysis, dependencies);
  return result.scopeItems;
}
