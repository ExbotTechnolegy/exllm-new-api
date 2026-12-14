package service

import (
	"errors"
	"os"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

func ModelGroupFamily(group string) string {
	switch group {
	case "codex-plus", "codex-svip":
		return "codex"
	case "chatgpt-image":
		return "gpt-image"
	case "claude-max-code", "claude-aws":
		return "claude"
	case "gemini":
		return "gemini"
	case "gemini-image":
		return "gemini-image"
	case "deepseek":
		return "deepseek"
	case "video":
		return "video"
	default:
		return ""
	}
}

func IsSelectableModelGroup(userGroup, family, group string) bool {
	return IsPublishedGroup(group) && isAuthorizedModelGroup(userGroup, family, group)
}

func isAuthorizedModelGroup(userGroup, family, group string) bool {
	return family != "" && ModelGroupFamily(group) == family &&
		IsUserSelectableGroup(userGroup, group)
}

// GetRequestModelGroups rechecks saved bindings against current permissions.
func GetRequestModelGroups(c *gin.Context) []string {
	value, _ := common.GetContextKey(c, constant.ContextKeyTokenModelGroups)
	bindings, _ := value.(map[string]string)
	var groups []string
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	for family, group := range bindings {
		if isAuthorizedModelGroup(userGroup, family, group) {
			groups = append(groups, group)
		}
	}
	slices.Sort(groups)
	return groups
}

// ResolveTokenModelGroup uses the same enabled routes and endpoint filters as
// regular channel selection. A match fixes both the billing and retry group.
func ResolveTokenModelGroup(c *gin.Context, modelName string) error {
	if _, resolved := common.GetContextKey(c, constant.ContextKeyBoundModelGroup); modelName == "" || resolved {
		return nil
	}
	groups := GetRequestModelGroups(c)
	if len(groups) == 0 {
		return nil
	}
	constraints := GetChannelConstraints(c)
	constraints.AddFilter(dto.ChannelFilter{Kind: dto.FilterRequestPath, RequestPath: c.Request.URL.Path})
	var matched string
	for _, group := range groups {
		channel, err := model.GetRandomSatisfiedChannel(group, modelName, 0, constraints.Filters)
		if err != nil {
			return err
		}
		if channel == nil || channel.Status != common.ChannelStatusEnabled {
			continue
		}
		if matched != "" {
			return errors.New("multiple model group bindings match this model")
		}
		matched = group
	}
	if matched != "" {
		common.SetContextKey(c, constant.ContextKeyUsingGroup, matched)
		common.SetContextKey(c, constant.ContextKeyTokenGroup, matched)
	}
	common.SetContextKey(c, constant.ContextKeyBoundModelGroup, matched)
	return nil
}

// IsPublishedGroup controls catalogue and new-key availability. Existing
// token authentication and Auto routing use their original group permissions.
func IsPublishedGroup(group string) bool {
	published := strings.TrimSpace(os.Getenv("EXAI_PUBLISHED_GROUPS"))
	if published == "" {
		return true
	}
	for name := range strings.SplitSeq(published, ",") {
		if strings.TrimSpace(name) == group && group != "" {
			return true
		}
	}
	return false
}

func GetUserUsableGroups(userGroup string) map[string]string {
	groupsCopy := setting.GetUserUsableGroupsCopy()
	if userGroup != "" {
		specialSettings, b := ratio_setting.GetGroupRatioSetting().GroupSpecialUsableGroup.Get(userGroup)
		if b {
			// 处理特殊可用分组
			for specialGroup, desc := range specialSettings {
				if after, ok := strings.CutPrefix(specialGroup, "-:"); ok {
					// 移除分组
					groupToRemove := after
					delete(groupsCopy, groupToRemove)
				} else if after, ok := strings.CutPrefix(specialGroup, "+:"); ok {
					// 添加分组
					groupToAdd := after
					groupsCopy[groupToAdd] = desc
				} else {
					// 直接添加分组
					groupsCopy[specialGroup] = desc
				}
			}
		}
		// 如果userGroup不在UserUsableGroups中，返回UserUsableGroups + userGroup。
		// 描述是英文源文本，由 web 控制台翻译；管理员配置的描述原样显示。
		if _, ok := groupsCopy[userGroup]; !ok {
			groupsCopy[userGroup] = "User group"
		}
	}
	return groupsCopy
}

func GroupInUserUsableGroups(userGroup, groupName string) bool {
	_, ok := GetUserUsableGroups(userGroup)[groupName]
	return ok
}

func IsUserSelectableGroup(userGroup, groupName string) bool {
	if groupName == "" || groupName == "auto" {
		return false
	}
	return GroupInUserUsableGroups(userGroup, groupName) && ratio_setting.ContainsGroupRatio(groupName)
}

// GetUserAutoGroup 根据用户分组获取自动分组设置
func GetUserAutoGroup(userGroup string) []string {
	autoGroups := make([]string, 0)
	seen := make(map[string]struct{})
	for _, group := range setting.GetAutoGroups() {
		if !IsUserSelectableGroup(userGroup, group) {
			continue
		}
		if _, ok := seen[group]; ok {
			continue
		}
		seen[group] = struct{}{}
		autoGroups = append(autoGroups, group)
	}
	return autoGroups
}

// FilterUserTokenAutoGroups applies current permissions before the current
// per-token limit. It intentionally does not fall back to the global Auto list.
func FilterUserTokenAutoGroups(userGroup string, groups []string) []string {
	maxCount := setting.GetMaxTokenAutoGroups()
	filtered := make([]string, 0, min(len(groups), maxCount))
	seen := make(map[string]struct{})
	for _, group := range groups {
		if !IsUserSelectableGroup(userGroup, group) {
			continue
		}
		if _, ok := seen[group]; ok {
			continue
		}
		seen[group] = struct{}{}
		filtered = append(filtered, group)
		if len(filtered) == maxCount {
			break
		}
	}
	return filtered
}

// GetRequestAutoGroups resolves the ordered Auto groups for the current token.
// The absence of the context value means that the token inherits the complete
// global Auto list; a present (even empty) value is an explicit token snapshot.
func GetRequestAutoGroups(c *gin.Context, userGroup string) []string {
	value, ok := common.GetContextKey(c, constant.ContextKeyTokenAutoGroups)
	if !ok {
		return GetUserAutoGroup(userGroup)
	}
	groups, ok := value.([]string)
	if !ok {
		return []string{}
	}
	return FilterUserTokenAutoGroups(userGroup, groups)
}

// GetGroupsEnabledModels 按 groups 顺序获取各分组启用的模型并去重
func GetGroupsEnabledModels(groups []string) []string {
	seen := make(map[string]struct{})
	models := make([]string, 0)
	for _, group := range groups {
		for _, modelName := range model.GetGroupEnabledModels(group) {
			if _, ok := seen[modelName]; !ok {
				seen[modelName] = struct{}{}
				models = append(models, modelName)
			}
		}
	}
	return models
}

// GetUserGroupRatio 获取用户使用某个分组的倍率
// userGroup 用户分组
// group 需要获取倍率的分组
func GetUserGroupRatio(userGroup, group string) float64 {
	ratio, ok := ratio_setting.GetGroupGroupRatio(userGroup, group)
	if ok {
		return ratio
	}
	return ratio_setting.GetGroupRatio(group)
}
