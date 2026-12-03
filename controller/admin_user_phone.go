package controller

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

type adminUserWithPhone struct {
	*model.User
	PhoneBound  *bool  `json:"phone_bound,omitempty"`
	PhoneNumber string `json:"phone_number,omitempty"`
}

// adminUsersWithPhones is used only by the administrator list, search and
// detail endpoints. Full contact details are returned only for a detail view.
func adminUsersWithPhones(c *gin.Context, users []*model.User, full bool) ([]adminUserWithPhone, error) {
	items := make([]adminUserWithPhone, len(users))
	byID := make(map[int]*adminUserWithPhone, len(users))
	ids := make([]int, 0, len(users))
	role := c.GetInt("role")
	for i, user := range users {
		items[i].User = user
		if user.Role == common.RoleCommonUser && !user.DeletedAt.Valid && role >= common.RoleAdminUser && canManageTargetRole(role, user.Role) {
			items[i].PhoneBound = new(bool)
			ids = append(ids, user.Id)
			byID[user.Id] = &items[i]
		}
	}
	if len(ids) == 0 {
		return items, nil
	}
	var claims []model.ExternalIdentityClaim
	if err := model.DB.WithContext(c.Request.Context()).Select("user_id", "subject", "phone_ciphertext").
		Where("provider = ? AND user_id IN ?", service.PhoneBindingProvider, ids).Find(&claims).Error; err != nil {
		return nil, err
	}
	for _, claim := range claims {
		item := byID[claim.UserId]
		*item.PhoneBound = true
		phone := service.OpenPhoneContact(claim)
		if phone != "" && !full {
			phone = phone[:3] + "****" + phone[7:]
		}
		item.PhoneNumber = phone
	}
	return items, nil
}
