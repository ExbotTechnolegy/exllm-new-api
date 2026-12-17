package controller

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"strconv"
	"time"
)

func PostpaidStatus(c *gin.Context) {
	id := c.GetInt("id")
	if raw := c.Param("id"); raw != "" {
		target, err := strconv.Atoi(raw)
		if err != nil || target <= 0 {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		user, err := model.GetUserById(target, false)
		if err != nil || !canManageTargetRole(c.GetInt("role"), user.Role) {
			common.ApiError(c, model.ErrUserQuotaPermission)
			return
		}
		id = target
	}
	summary, err := model.GetPostpaidSummary(id, time.Now())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, summary)
}

func UpdatePostpaid(c *gin.Context) {
	var input struct {
		Action    string `json:"action"`
		Amount    *int   `json:"amount"`
		Reference string `json:"reference"`
	}
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 || c.ShouldBindJSON(&input) != nil || input.Amount == nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.ManagePostpaid(id, c.GetInt("id"), c.GetInt("role"), input.Action, *input.Amount, input.Reference); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}
